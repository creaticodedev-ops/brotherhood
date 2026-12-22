import assert from 'node:assert/strict'
import test from 'node:test'
import { toOrder } from '../models/MerchOrder.js'
import { ADMIN_ONLY_PERMISSIONS, STAFF_PERMISSIONS } from '../models/StaffAccount.js'

test('public order payload never exposes phone, address or internal notes', () => {
  const publicOrder = toOrder(
    {
      _id: 'a'.repeat(24),
      reference: 'BH-TEST',
      status: 'new',
      paymentStatus: 'pending',
      paymentMethod: 'cod',
      plannedPaymentDate: '2026-12-24',
      deliveryMethod: 'pickup',
      deliveryLabel: 'Pickup',
      deliveryFee: 0,
      lines: [],
      subtotal: 100,
      total: 100,
      currency: 'MAD',
      customer: {
        firstName: 'Sara',
        lastName: 'Test',
        phone: '+212600000000',
        city: 'Safi',
        address: 'Secret street 12',
        notes: 'private note',
      },
      notes: 'admin note',
      history: [{ action: 'created', detail: 'x', author: 'public' }],
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    { publicView: true },
  )
  assert.equal(publicOrder.customer.phone, undefined)
  assert.equal(publicOrder.customer.address, undefined)
  assert.equal(publicOrder.notes, undefined)
  assert.equal(publicOrder.history, undefined)
  assert.equal(publicOrder.customer.firstName, 'Sara')
  assert.equal(publicOrder.customer.city, 'Safi')
  assert.equal(publicOrder.plannedPaymentDate, '2026-12-24')
})

test('financial merch permissions stay admin-only', () => {
  assert.equal(STAFF_PERMISSIONS.includes('merch.finance'), false)
  assert.equal(STAFF_PERMISSIONS.includes('merch.settings'), false)
  assert.ok(ADMIN_ONLY_PERMISSIONS.includes('merch.finance'))
  assert.ok(ADMIN_ONLY_PERMISSIONS.includes('merch.settings'))
  assert.ok(STAFF_PERMISSIONS.includes('merch.orders'))
})
