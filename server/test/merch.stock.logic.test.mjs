import assert from 'node:assert/strict'
import test from 'node:test'
import { availableStock } from '../models/MerchProduct.js'

/** Mirrors the reservation gate used by merchStock without touching a database. */
const tryReserve = (variant, quantity) => {
  if (!variant || variant.available === false || availableStock(variant) < quantity) return false
  variant.reserved = (variant.reserved || 0) + quantity
  return true
}

test('available stock never goes negative under sequential competing reserves', () => {
  const variant = { available: true, stock: 3, reserved: 0 }
  const outcomes = []
  for (let i = 0; i < 5; i += 1) outcomes.push(tryReserve(variant, 1))
  assert.deepEqual(outcomes, [true, true, true, false, false])
  assert.equal(availableStock(variant), 0)
  assert.equal(variant.reserved, 3)
})

test('cancellation-style release restores sellable units without double-deduct', () => {
  const variant = { available: true, stock: 5, reserved: 2 }
  const release = (quantity) => {
    variant.reserved = Math.max(0, (variant.reserved || 0) - quantity)
  }
  const commit = (quantity) => {
    variant.reserved = Math.max(0, (variant.reserved || 0) - quantity)
    variant.stock = Math.max(0, (variant.stock || 0) - quantity)
  }
  release(2)
  assert.equal(availableStock(variant), 5)
  tryReserve(variant, 2)
  commit(2)
  assert.equal(variant.stock, 3)
  assert.equal(variant.reserved, 0)
  assert.equal(availableStock(variant), 3)
})
