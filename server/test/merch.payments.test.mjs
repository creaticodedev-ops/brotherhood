import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import mongoose from 'mongoose'
import { MerchOrder, toOrder } from '../models/MerchOrder.js'
import { ledgerSnapshot, parseAmountToCents } from '../services/merchLedger.js'
import { correctOrderPayment, recordOrderPayment, reverseOrderPayment } from '../services/merchPayments.js'
import { STAFF_PERMISSIONS } from '../models/StaffAccount.js'

const isolatedUri = () => {
  const fromEnv = String(process.env.MONGODB_URI_TEST || '').trim()
  if (fromEnv && /test/i.test(fromEnv) && !/atlas|mongodb\.net/i.test(fromEnv)) return fromEnv
  try {
    const line = fs
      .readFileSync(new URL('../.env', import.meta.url), 'utf8')
      .split(/\r?\n/)
      .find((item) => item.startsWith('MONGODB_URI='))
    const uri = (line || '').slice('MONGODB_URI='.length).trim()
    return /^mongodb:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(uri) ? uri : ''
  } catch {
    return ''
  }
}

test('ledger amounts stay in integer centimes', () => {
  assert.equal(parseAmountToCents('80.50'), 8050)
  assert.equal(parseAmountToCents('80,5'), 8050)
  assert.equal(parseAmountToCents('-1'), null)
  assert.equal(parseAmountToCents('12.345'), null)
  const unpaid = ledgerSnapshot({ total: 200, paymentStatus: 'pending', plannedPaymentDate: '2020-01-01', status: 'new' }, '2026-12-22')
  assert.equal(unpaid.status, 'pending')
  assert.equal(unpaid.collectedCents, 0)
  assert.equal(unpaid.remainingCents, 20000)
  assert.equal(unpaid.overdue, true)
  const legacy = ledgerSnapshot({ total: 200, paymentStatus: 'confirmed', payments: [] }, '2026-12-22')
  assert.equal(legacy.status, 'confirmed')
  assert.equal(legacy.collected, 200)
  assert.equal(legacy.remaining, 0)
})

test('public order payload still hides the payment ledger', () => {
  const view = toOrder(
    {
      _id: 'b'.repeat(24),
      reference: 'BH-PAY',
      status: 'new',
      paymentStatus: 'partial',
      paymentMethod: 'cash',
      plannedPaymentDate: '2026-12-24',
      deliveryMethod: 'none',
      lines: [],
      subtotal: 200,
      total: 200,
      currency: 'MAD',
      payments: [{ id: 'p1', amountCents: 5000, status: 'confirmed', paidAt: '2026-12-20', method: 'cash' }],
      customer: { firstName: 'Sara', lastName: 'Test', phone: '+2126', city: '', address: '', notes: '' },
    },
    { publicView: true },
  )
  assert.equal(view.payments, undefined)
  assert.equal(view.collected, undefined)
  assert.equal(view.remaining, undefined)
})

test('staff cannot record merch payments', () => {
  assert.equal(STAFF_PERMISSIONS.includes('merch.finance'), false)
})

test('partial payments, corrections and concurrent writes stay consistent', async (t) => {
  const uri = isolatedUri()
  if (!uri) return t.skip('isolated DB only — set MONGODB_URI_TEST or local MONGODB_URI=mongodb://127.0.0.1:27017/brotherhood-test')
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 })
  } catch {
    return t.skip('isolated database is not running')
  }

  const reference = `BH-PAY-${Date.now()}`
  const order = await MerchOrder.create({
    reference,
    status: 'new',
    paymentStatus: 'pending',
    plannedPaymentDate: '2020-01-01',
    customer: { firstName: 'Pay', lastName: 'Test', phone: '+212600000001' },
    lines: [
      {
        productId: new mongoose.Types.ObjectId(),
        variantId: 'pay',
        slug: 'pay-test',
        title: 'Pay test',
        unitPrice: 200,
        quantity: 1,
        lineTotal: 200,
      },
    ],
    subtotal: 200,
    total: 200,
    currency: 'MAD',
  })

  try {
    await assert.rejects(() => recordOrderPayment(order._id, { amount: -10, paidAt: '2026-12-20', method: 'cash', idempotencyKey: 'neg' }, { name: 'Amina' }), /greater than zero/)
    await assert.rejects(() => recordOrderPayment(order._id, { amount: 250, paidAt: '2026-12-20', method: 'cash', idempotencyKey: 'over' }, { name: 'Amina' }), /outstanding/)

    const first = await recordOrderPayment(order._id, { amount: '80', paidAt: '2026-12-20', method: 'cash', reference: 'R1', note: 'Acompte', idempotencyKey: 'pay-1' }, { name: 'Amina' })
    assert.equal(first.paymentStatus, 'partial')
    assert.equal(ledgerSnapshot(first).collected, 80)
    assert.equal(ledgerSnapshot(first).remaining, 120)

    const duplicate = await recordOrderPayment(order._id, { amount: '80', paidAt: '2026-12-20', method: 'cash', idempotencyKey: 'pay-1' }, { name: 'Amina' })
    assert.equal(duplicate.payments.filter((item) => item.status === 'confirmed').length, 1)

    const second = await recordOrderPayment(order._id, { amount: 50, paidAt: '2026-12-21', method: 'transfer', idempotencyKey: 'pay-2' }, { name: 'Amina' })
    assert.equal(ledgerSnapshot(second).collected, 130)
    assert.equal(second.paymentStatus, 'partial')

    const paymentId = second.payments.find((item) => item.idempotencyKey === 'pay-2').id
    await assert.rejects(() => reverseOrderPayment(order._id, paymentId, { reason: '' }, { name: 'Amina' }), /reason/)
    const reversed = await reverseOrderPayment(order._id, paymentId, { reason: 'Saisie erronée' }, { name: 'Amina' })
    assert.equal(ledgerSnapshot(reversed).collected, 80)
    assert.equal(reversed.payments.find((item) => item.id === paymentId).status, 'reversed')
    assert.equal(reversed.history.at(-1).action, 'payment-reversal')

    const firstId = reversed.payments.find((item) => item.idempotencyKey === 'pay-1').id
    const corrected = await correctOrderPayment(
      order._id,
      firstId,
      { amount: 90, paidAt: '2026-12-20', method: 'cash', reason: 'Montant corrigé', idempotencyKey: 'pay-1-fix' },
      { name: 'Amina' },
    )
    assert.equal(ledgerSnapshot(corrected).collected, 90)
    assert.equal(corrected.payments.find((item) => item.id === firstId).status, 'reversed')

    const raced = await Promise.allSettled([
      recordOrderPayment(order._id, { amount: 110, paidAt: '2026-12-22', method: 'cash', idempotencyKey: 'race-a' }, { name: 'A' }),
      recordOrderPayment(order._id, { amount: 110, paidAt: '2026-12-22', method: 'cash', idempotencyKey: 'race-b' }, { name: 'B' }),
    ])
    const fulfilled = raced.filter((item) => item.status === 'fulfilled')
    const rejected = raced.filter((item) => item.status === 'rejected')
    assert.equal(fulfilled.length, 1)
    assert.equal(rejected.length, 1)
    const latest = await MerchOrder.findById(order._id)
    assert.equal(ledgerSnapshot(latest).collected, 200)
    assert.equal(latest.paymentStatus, 'confirmed')
    assert.equal(ledgerSnapshot(latest).remaining, 0)
  } finally {
    await MerchOrder.deleteOne({ _id: order._id })
    if (mongoose.connection.readyState) await mongoose.disconnect()
  }
})
