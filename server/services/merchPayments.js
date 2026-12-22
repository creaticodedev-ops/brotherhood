import { randomBytes } from 'node:crypto'
import { MerchOrder } from '../models/MerchOrder.js'
import { YMD } from './merchDisplay.js'
import { ledgerSnapshot, parseAmountToCents, PAYMENT_METHODS, toCents } from './merchLedger.js'

const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '')

const fail = (status, message, fields) => {
  throw Object.assign(new Error(message), { status, expose: message, fields })
}

const newId = () => randomBytes(8).toString('hex')

const actorName = (actor) => text(actor?.name || actor?.email || 'admin', 80)

const seedLegacy = (doc) => {
  if ((doc.payments || []).length) return
  if (doc.paymentStatus !== 'confirmed') return
  const amountCents = Math.max(0, toCents(doc.total || 0) || 0)
  if (!amountCents) return
  doc.payments = [
    {
      id: 'legacy-confirmed',
      amountCents,
      paidAt: '',
      method: doc.paymentMethod || 'legacy',
      reference: '',
      note: 'Historical confirmed payment',
      status: 'confirmed',
      recordedBy: 'system',
      recordedAt: doc.updatedAt || doc.createdAt || new Date(),
      idempotencyKey: `legacy-${doc._id}`,
    },
  ]
}

const applyDerived = (doc) => {
  const snap = ledgerSnapshot(doc)
  if (doc.paymentStatus !== 'refunded' && doc.paymentStatus !== 'failed') {
    doc.paymentStatus = snap.status
  } else if (snap.collectedCents > 0 && snap.remainingCents === 0) {
    doc.paymentStatus = 'confirmed'
  }
  doc.collectedCents = snap.collectedCents
  return snap
}

const persist = async (doc, expectedRevision) => {
  const snap = applyDerived(doc)
  const revisionFilter =
    expectedRevision === 0
      ? { $or: [{ paymentRevision: 0 }, { paymentRevision: { $exists: false } }] }
      : { paymentRevision: expectedRevision }
  return MerchOrder.findOneAndUpdate(
    { _id: doc._id, ...revisionFilter },
    {
      $set: {
        payments: doc.payments,
        paymentStatus: doc.paymentStatus,
        collectedCents: snap.collectedCents,
        history: doc.history,
      },
      $inc: { paymentRevision: 1 },
    },
    { new: true },
  )
}

const withRetry = async (orderId, work) => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const doc = await MerchOrder.findById(orderId)
    if (!doc) fail(404, 'Not found')
    const revision = Number(doc.paymentRevision) || 0
    const result = await work(doc, revision)
    if (result?.retry) continue
    if (result?.doc) return result.doc
  }
  fail(409, 'Payment could not be saved because another update landed first')
}

export const recordOrderPayment = async (orderId, body, actor) => {
  const amountCents = parseAmountToCents(body?.amount)
  if (amountCents == null || amountCents <= 0) fail(422, 'Payment amount must be greater than zero', { amount: 'invalid' })
  const paidAt = text(body?.paidAt, 10)
  if (!YMD.test(paidAt)) fail(422, 'Payment date is required', { paidAt: 'invalid' })
  const method = text(body?.method, 40)
  if (!PAYMENT_METHODS.includes(method)) fail(422, 'Payment method is required', { method: 'invalid' })
  const idempotencyKey = text(body?.idempotencyKey, 80)
  if (!idempotencyKey) fail(422, 'Payment idempotency key is required', { idempotencyKey: 'required' })

  return withRetry(orderId, async (doc, revision) => {
    if (doc.status === 'cancelled') fail(409, 'Cancelled orders cannot receive payments')
    const existing = (doc.payments || []).find((item) => item.idempotencyKey === idempotencyKey)
    if (existing) return { doc }

    seedLegacy(doc)
    const snap = ledgerSnapshot(doc)
    if (amountCents > snap.remainingCents) fail(422, 'Payment exceeds the outstanding balance', { amount: 'exceeds' })

    doc.payments.push({
      id: newId(),
      amountCents,
      paidAt,
      method,
      reference: text(body?.reference, 80),
      note: text(body?.note, 300),
      status: 'confirmed',
      recordedBy: actorName(actor),
      recordedAt: new Date(),
      idempotencyKey,
    })
    const next = ledgerSnapshot(doc)
    doc.history.push({
      action: 'payment',
      detail: `payment|${next.collected - snap.collected}|${next.remaining}`,
      author: actorName(actor),
    })
    const saved = await persist(doc, revision)
    if (!saved) return { retry: true }
    return { doc: saved }
  })
}

export const reverseOrderPayment = async (orderId, paymentId, body, actor) => {
  const reason = text(body?.reason, 300)
  if (reason.length < 3) fail(422, 'A reversal reason is required', { reason: 'required' })

  return withRetry(orderId, async (doc, revision) => {
    seedLegacy(doc)
    const payment = (doc.payments || []).find((item) => item.id === paymentId)
    if (!payment) fail(404, 'Payment not found')
    if (payment.status !== 'confirmed') fail(409, 'Only a confirmed payment can be reversed')
    payment.status = 'reversed'
    payment.reversedBy = actorName(actor)
    payment.reversedAt = new Date()
    payment.reversalReason = reason
    const snap = ledgerSnapshot(doc)
    if (doc.paymentStatus === 'refunded' || doc.paymentStatus === 'failed') doc.paymentStatus = snap.status === 'confirmed' ? 'confirmed' : snap.collectedCents > 0 ? 'partial' : 'pending'
    doc.history.push({
      action: 'payment-reversal',
      detail: `payment-reversal|${payment.amountCents / 100}|${reason}`,
      author: actorName(actor),
    })
    const saved = await persist(doc, revision)
    if (!saved) return { retry: true }
    return { doc: saved }
  })
}

export const correctOrderPayment = async (orderId, paymentId, body, actor) => {
  const reason = text(body?.reason, 300)
  if (reason.length < 3) fail(422, 'A correction reason is required', { reason: 'required' })
  const amountCents = parseAmountToCents(body?.amount)
  if (amountCents == null || amountCents <= 0) fail(422, 'Payment amount must be greater than zero', { amount: 'invalid' })
  const paidAt = text(body?.paidAt, 10)
  if (!YMD.test(paidAt)) fail(422, 'Payment date is required', { paidAt: 'invalid' })
  const method = text(body?.method, 40)
  if (!PAYMENT_METHODS.includes(method)) fail(422, 'Payment method is required', { method: 'invalid' })
  const idempotencyKey = text(body?.idempotencyKey, 80)
  if (!idempotencyKey) fail(422, 'Payment idempotency key is required', { idempotencyKey: 'required' })

  return withRetry(orderId, async (doc, revision) => {
    if (doc.status === 'cancelled') fail(409, 'Cancelled orders cannot receive payments')
    const existing = (doc.payments || []).find((item) => item.idempotencyKey === idempotencyKey)
    if (existing) return { doc }

    seedLegacy(doc)
    const payment = (doc.payments || []).find((item) => item.id === paymentId)
    if (!payment) fail(404, 'Payment not found')
    if (payment.status !== 'confirmed') fail(409, 'Only a confirmed payment can be corrected')

    payment.status = 'reversed'
    payment.reversedBy = actorName(actor)
    payment.reversedAt = new Date()
    payment.reversalReason = reason

    const snap = ledgerSnapshot(doc)
    if (amountCents > snap.remainingCents) fail(422, 'Payment exceeds the outstanding balance', { amount: 'exceeds' })

    doc.payments.push({
      id: newId(),
      amountCents,
      paidAt,
      method,
      reference: text(body?.reference, 80),
      note: text(body?.note, 240) ? `${text(body.note, 240)} · ${reason}` : reason,
      status: 'confirmed',
      recordedBy: actorName(actor),
      recordedAt: new Date(),
      idempotencyKey,
      correctionOf: paymentId,
    })
    if (doc.paymentStatus === 'refunded' || doc.paymentStatus === 'failed') {
      const next = ledgerSnapshot({ ...doc.toObject(), paymentStatus: 'pending' })
      doc.paymentStatus = next.status
    }
    doc.history.push({
      action: 'payment-correction',
      detail: `payment-correction|${payment.amountCents / 100}|${amountCents / 100}|${reason}`,
      author: actorName(actor),
    })
    const saved = await persist(doc, revision)
    if (!saved) return { retry: true }
    return { doc: saved }
  })
}
