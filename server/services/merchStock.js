import mongoose from 'mongoose'
import { MerchInventoryMovement } from '../models/MerchInventoryMovement.js'
import { availableStock, MerchProduct } from '../models/MerchProduct.js'

const asAttrs = (attrs) => {
  if (!attrs) return {}
  if (attrs instanceof Map) return Object.fromEntries(attrs.entries())
  return { ...attrs }
}

export const findVariant = (product, variantId) => (product.variants || []).find((item) => item.id === variantId)

/** Atomically reserve stock for checkout. Rolls back all lines if any variant is insufficient. */
export const reserveStock = async (lines, { orderId = null, actor = 'system' } = {}) => {
  const reserved = []
  try {
    for (const line of lines) {
      const quantity = Math.max(0, Math.round(Number(line.quantity) || 0))
      const variantId = line.variantId
      if (!quantity || !variantId) throw Object.assign(new Error('Invalid quantity'), { status: 422, expose: 'Invalid quantity' })

      const before = await MerchProduct.findById(line.productId).lean()
      if (!before) throw Object.assign(new Error('Product unavailable'), { status: 409, expose: 'Product unavailable' })
      const beforeVariant = (before.variants || []).find((item) => item.id === variantId)
      if (!beforeVariant || beforeVariant.available === false || availableStock(beforeVariant) < quantity) {
        throw Object.assign(new Error('Insufficient stock'), { status: 409, expose: 'Insufficient stock' })
      }

      const result = await MerchProduct.updateOne({ _id: line.productId }, [
        {
          $set: {
            variants: {
              $map: {
                input: '$variants',
                as: 'v',
                in: {
                  $cond: [
                    {
                      $and: [
                        { $eq: ['$$v.id', variantId] },
                        { $ne: ['$$v.available', false] },
                        { $gte: [{ $subtract: ['$$v.stock', { $ifNull: ['$$v.reserved', 0] }] }, quantity] },
                      ],
                    },
                    {
                      $mergeObjects: ['$$v', { reserved: { $add: [{ $ifNull: ['$$v.reserved', 0] }, quantity] } }],
                    },
                    '$$v',
                  ],
                },
              },
            },
          },
        },
      ])

      const doc = await MerchProduct.findById(line.productId)
      const variant = findVariant(doc, variantId)
      if (!result.modifiedCount || !variant || (variant.reserved || 0) < (beforeVariant.reserved || 0) + quantity) {
        throw Object.assign(new Error('Insufficient stock'), { status: 409, expose: 'Insufficient stock' })
      }

      await MerchInventoryMovement.create({
        product: doc._id,
        variantId: variant.id,
        sku: variant.sku,
        delta: 0,
        stockAfter: variant.stock,
        reservedAfter: variant.reserved,
        reason: 'order_reserve',
        note: `Reserved ${quantity}`,
        order: orderId,
        actor,
      })
      reserved.push({ productId: String(doc._id), variantId: variant.id, quantity })
    }
    return reserved
  } catch (error) {
    for (const item of reserved.reverse()) {
      await releaseReservedLine(item.productId, item.variantId, item.quantity, { orderId, actor, reason: 'order_release' })
    }
    throw error
  }
}

export const releaseReservedLine = async (productId, variantId, quantity, { orderId = null, actor = 'system', reason = 'order_release' } = {}) => {
  if (!mongoose.isValidObjectId(productId) || quantity <= 0) return
  const product = await MerchProduct.findById(productId)
  if (!product) return
  const variant = findVariant(product, variantId)
  if (!variant) return
  variant.reserved = Math.max(0, (variant.reserved || 0) - quantity)
  product.markModified('variants')
  await product.save()
  await MerchInventoryMovement.create({
    product: product._id,
    variantId,
    sku: variant.sku,
    delta: 0,
    stockAfter: variant.stock,
    reservedAfter: variant.reserved,
    reason,
    note: `Released ${quantity}`,
    order: orderId,
    actor,
  })
}

export const releaseOrderStock = async (order, actor = 'system') => {
  if (!order?.stockReserved || order.stockReleased) return
  for (const line of order.lines || []) {
    await releaseReservedLine(line.productId, line.variantId, line.quantity, { orderId: order._id, actor })
  }
  order.stockReleased = true
  order.stockReserved = false
}

/** Convert reserved units into committed stock when order is confirmed/fulfilled path starts. */
export const commitOrderStock = async (order, actor = 'system') => {
  if (!order?.stockReserved || order.stockReleased) return
  for (const line of order.lines || []) {
    const product = await MerchProduct.findById(line.productId)
    if (!product) continue
    const variant = findVariant(product, line.variantId)
    if (!variant) continue
    const qty = line.quantity
    variant.reserved = Math.max(0, (variant.reserved || 0) - qty)
    variant.stock = Math.max(0, (variant.stock || 0) - qty)
    product.markModified('variants')
    await product.save()
    await MerchInventoryMovement.create({
      product: product._id,
      variantId: variant.id,
      sku: variant.sku,
      delta: -qty,
      stockAfter: variant.stock,
      reservedAfter: variant.reserved,
      reason: 'order_commit',
      note: `Committed ${qty}`,
      order: order._id,
      actor,
    })
  }
  order.stockReserved = false
  order.stockReleased = false
}

export const adjustStock = async (productId, variantId, delta, { reason = 'adjustment', note = '', actor = '' } = {}) => {
  const product = await MerchProduct.findById(productId)
  if (!product) throw Object.assign(new Error('Not found'), { status: 404, expose: 'Not found' })
  const variant = findVariant(product, variantId)
  if (!variant) throw Object.assign(new Error('Variant not found'), { status: 404, expose: 'Variant not found' })
  const next = (variant.stock || 0) + Number(delta)
  if (!Number.isFinite(next) || next < 0) {
    throw Object.assign(new Error('Invalid stock'), { status: 422, expose: 'Stock cannot be negative' })
  }
  if (next < (variant.reserved || 0)) {
    throw Object.assign(new Error('Invalid stock'), { status: 422, expose: 'Stock below reserved units' })
  }
  variant.stock = next
  product.markModified('variants')
  await product.save()
  await MerchInventoryMovement.create({
    product: product._id,
    variantId,
    sku: variant.sku,
    delta: Number(delta),
    stockAfter: variant.stock,
    reservedAfter: variant.reserved || 0,
    reason,
    note: note.slice(0, 300),
    actor,
  })
  return product
}

export const variantLabel = (attributes) =>
  Object.entries(asAttrs(attributes))
    .map(([, value]) => value)
    .filter(Boolean)
    .join(' / ')
