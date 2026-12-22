import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import mongoose from 'mongoose'
import { MerchOrder } from '../models/MerchOrder.js'
import { MerchProduct } from '../models/MerchProduct.js'
import { MerchSettings } from '../models/MerchSettings.js'
import { createMerchOrder, updateOrderStatus } from '../services/merchOrders.js'
import { availableStock } from '../models/MerchProduct.js'
import { reserveStock } from '../services/merchStock.js'
import { shopTodayYmd } from '../services/merchDisplay.js'

/** Prefer an explicit isolated test URI, otherwise local Mongo only — never Atlas/production. */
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

const PREFIX = `merch-test-${Date.now()}`

test('merch journey + concurrent stock use isolated local Mongo only', async (t) => {
  const uri = isolatedUri()
  if (!uri) return t.skip('isolated DB only — set MONGODB_URI_TEST or local MONGODB_URI=mongodb://127.0.0.1:27017/brotherhood-test')
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 })
  } catch {
    return t.skip('isolated database is not running')
  }

  const slug = `${PREFIX}-hoodie`
  let product
  let order
  try {
    await MerchSettings.findOneAndUpdate(
      { key: 'merch' },
      {
        $setOnInsert: {
          key: 'merch',
          storeEnabled: true,
          orderingEnabled: true,
          currency: 'MAD',
          deliveryMethods: [{ id: 'pickup', label: 'Pickup', fee: 0, enabled: true, requiresAddress: false }],
          paymentMethods: [{ id: 'cod', label: 'COD', enabled: true }],
        },
      },
      { upsert: true, new: true },
    )

    product = await MerchProduct.create({
      slug,
      title: 'Test Hoodie',
      summary: 'Isolated test product',
      description: 'Not for production',
      kind: 'clothing',
      category: 'Test',
      basePrice: 249,
      currency: 'MAD',
      published: true,
      images: [{ src: '/media/sports-team.jpg', alt: 'Test' }],
      attributes: [
        {
          id: 'color',
          name: 'Couleur',
          kind: 'color',
          options: [
            { id: 'noir', label: 'Noir', value: 'noir', hex: '#111111' },
            { id: 'rouge', label: 'Rouge', value: 'rouge', hex: '#FF2948' },
          ],
        },
        {
          id: 'size',
          name: 'Taille',
          kind: 'size',
          options: [
            { id: 'l', label: 'L', value: 'l' },
            { id: 'xl', label: 'XL', value: 'xl' },
          ],
        },
      ],
      variants: [
        { id: 'noir-l', sku: `${slug}-noir-l`, attributes: { color: 'noir', size: 'l' }, price: 249, stock: 2, reserved: 0, available: true, images: [] },
        { id: 'noir-xl', sku: `${slug}-noir-xl`, attributes: { color: 'noir', size: 'xl' }, price: 249, stock: 1, reserved: 0, available: true, images: [] },
        { id: 'rouge-l', sku: `${slug}-rouge-l`, attributes: { color: 'rouge', size: 'l' }, price: 249, stock: 0, reserved: 0, available: true, images: [] },
      ],
      sections: { solidarity: 'Test solidarity copy' },
    })

    const { order: placed, reused } = await createMerchOrder({
      firstName: 'Test',
      lastName: 'Buyer',
      phone: '+212612345678',
      plannedPaymentDate: shopTodayYmd(),
      idempotencyKey: `${PREFIX}-order-1`,
      items: [{ productId: String(product._id), variantId: 'noir-l', quantity: 1 }],
    })
    order = placed
    assert.equal(reused, false)
    assert.match(order.reference, /^BH-/)
    assert.equal(order.total, 249)
    assert.equal(order.deliveryFee, 0)
    assert.equal(order.plannedPaymentDate, shopTodayYmd())
    assert.equal(order.paymentStatus, 'pending')
    assert.equal(order.lines[0].unitPrice, 249)

    const afterReserve = await MerchProduct.findById(product._id)
    const variant = afterReserve.variants.find((item) => item.id === 'noir-l')
    assert.equal(variant.stock, 2)
    assert.equal(variant.reserved, 1)
    assert.equal(availableStock(variant), 1)

    const { order: again, reused: reusedAgain } = await createMerchOrder({
      firstName: 'Test',
      lastName: 'Buyer',
      phone: '+212612345678',
      plannedPaymentDate: shopTodayYmd(),
      idempotencyKey: `${PREFIX}-order-1`,
      items: [{ productId: String(product._id), variantId: 'noir-l', quantity: 1 }],
    })
    assert.equal(reusedAgain, true)
    assert.equal(String(again._id), String(order._id))

    const racedReserve = await Promise.allSettled([
      reserveStock([{ productId: product._id, variantId: 'noir-l', quantity: 1 }], { actor: 'race-a' }),
      reserveStock([{ productId: product._id, variantId: 'noir-l', quantity: 1 }], { actor: 'race-b' }),
    ])
    assert.equal(racedReserve.filter((item) => item.status === 'fulfilled').length, 1)
    assert.equal(racedReserve.find((item) => item.status === 'rejected')?.reason?.status, 409)

    const raced = await MerchProduct.findById(product._id)
    const racedVariant = raced.variants.find((item) => item.id === 'noir-l')
    assert.equal(availableStock(racedVariant), 0)

    await updateOrderStatus(await MerchOrder.findById(order._id), 'cancelled', { name: 'test' })
    const released = await MerchProduct.findById(product._id)
    const releasedVariant = released.variants.find((item) => item.id === 'noir-l')
    assert.ok(releasedVariant.reserved >= 1)
  } finally {
    if (order?._id) await MerchOrder.deleteOne({ _id: order._id })
    await MerchOrder.deleteMany({ reference: new RegExp(`^BH-.*`), 'lines.slug': slug })
    if (product?._id) await MerchProduct.deleteOne({ _id: product._id })
    await MerchProduct.deleteMany({ slug: new RegExp(`^${PREFIX}`) })
    await mongoose.disconnect()
  }
})

test('server rejects client-supplied totals and unpublished products', async (t) => {
  const uri = isolatedUri()
  if (!uri) return t.skip('isolated database only')
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 })
  } catch {
    return t.skip('isolated database is not running')
  }

  const slug = `${PREFIX}-secure`
  let product
  try {
    product = await MerchProduct.create({
      slug,
      title: 'Hidden',
      basePrice: 100,
      published: false,
      variants: [{ id: 'default', sku: `${slug}-d`, attributes: {}, price: 100, stock: 5, reserved: 0, available: true, images: [] }],
    })
    await assert.rejects(
      () =>
        createMerchOrder({
          firstName: 'Hack',
          lastName: 'Attempt',
          phone: '+212612345678',
          plannedPaymentDate: shopTodayYmd(),
          items: [{ productId: String(product._id), variantId: 'default', quantity: 1, unitPrice: 1 }],
        }),
      (error) => error.status === 409,
    )
  } finally {
    if (product?._id) await MerchProduct.deleteOne({ _id: product._id })
    await mongoose.disconnect()
  }
})
