import assert from 'node:assert/strict'
import test from 'node:test'
import { ADMIN_ONLY_PERMISSIONS, ALL_PERMISSIONS, STAFF_PERMISSIONS } from '../models/StaffAccount.js'
import { ORDER_STATUSES, PAYMENT_STATUSES } from '../models/MerchOrder.js'
import { makeOrderReference } from '../services/merchOrders.js'

test('merch permissions are catalogued for staff and admin', () => {
  assert.ok(ALL_PERMISSIONS.includes('merch.products'))
  assert.ok(ALL_PERMISSIONS.includes('merch.orders'))
  assert.ok(ALL_PERMISSIONS.includes('merch.inventory'))
  assert.ok(STAFF_PERMISSIONS.includes('merch.orders'))
  assert.ok(STAFF_PERMISSIONS.includes('merch.inventory'))
  assert.ok(ADMIN_ONLY_PERMISSIONS.includes('merch.products'))
  assert.ok(ADMIN_ONLY_PERMISSIONS.includes('merch.settings'))
  assert.equal(STAFF_PERMISSIONS.includes('merch.finance'), false)
})

test('order and payment statuses are fixed pipelines', () => {
  assert.deepEqual(ORDER_STATUSES, ['new', 'confirmed', 'preparing', 'ready', 'shipped', 'delivered', 'cancelled'])
  assert.deepEqual(PAYMENT_STATUSES, ['pending', 'partial', 'confirmed', 'refunded', 'failed'])
})

test('order references are unique-looking Brotherhood codes', () => {
  const a = makeOrderReference()
  const b = makeOrderReference()
  assert.match(a, /^BH-[0-9A-Z]+-[0-9A-F]{6}$/i)
  assert.notEqual(a, b)
})
