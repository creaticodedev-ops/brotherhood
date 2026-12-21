import { randomBytes } from 'node:crypto'
import { MerchOrder, toOrder } from '../models/MerchOrder.js'
import { availableStock, MerchProduct } from '../models/MerchProduct.js'
import { loadMerchSettings } from '../models/MerchSettings.js'
import { commitOrderStock, findVariant, releaseOrderStock, reserveStock } from './merchStock.js'

const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '')

export const makeOrderReference = () => {
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '')
  const rand = randomBytes(3).toString('hex').toUpperCase()
  return `BH-${stamp}-${rand}`
}

/** Server-side pricing only — never trust client totals. */
export const buildOrderLines = async (rawItems = []) => {
  if (!Array.isArray(rawItems) || !rawItems.length) {
    throw Object.assign(new Error('Cart empty'), { status: 422, expose: 'Cart empty', fields: { items: 'required' } })
  }
  if (rawItems.length > 30) {
    throw Object.assign(new Error('Cart too large'), { status: 422, expose: 'Cart too large' })
  }

  const lines = []
  for (const item of rawItems.slice(0, 30)) {
    const quantity = Math.max(1, Math.min(100, Math.round(Number(item.quantity) || 0)))
    if (!quantity) {
      throw Object.assign(new Error('Invalid quantity'), { status: 422, expose: 'Invalid quantity' })
    }
    const product = await MerchProduct.findOne({ _id: item.productId, published: true })
    if (!product) {
      throw Object.assign(new Error('Product unavailable'), { status: 409, expose: 'Product unavailable' })
    }
    const variant = findVariant(product, item.variantId)
    if (!variant || variant.available === false) {
      throw Object.assign(new Error('Variant unavailable'), { status: 409, expose: 'Variant unavailable' })
    }
    if (availableStock(variant) < quantity) {
      throw Object.assign(new Error('Insufficient stock'), { status: 409, expose: 'Insufficient stock', fields: { stock: product.slug } })
    }
    const unitPrice = Number(variant.price)
    const image = variant.images?.[0]?.src || product.images?.[0]?.src || ''
    const attrs = variant.attributes instanceof Map ? Object.fromEntries(variant.attributes.entries()) : { ...(variant.attributes || {}) }
    lines.push({
      productId: product._id,
      variantId: variant.id,
      slug: product.slug,
      title: product.title,
      sku: variant.sku,
      attributes: attrs,
      image,
      unitPrice,
      quantity,
      lineTotal: Math.round(unitPrice * quantity * 100) / 100,
    })
  }
  const subtotal = Math.round(lines.reduce((sum, line) => sum + line.lineTotal, 0) * 100) / 100
  return { lines, subtotal }
}

export const createMerchOrder = async (body, { ip = '' } = {}) => {
  const settings = await loadMerchSettings()
  if (settings.storeEnabled === false || settings.orderingEnabled === false) {
    throw Object.assign(new Error('Ordering closed'), { status: 403, expose: 'Ordering is temporarily closed' })
  }

  const idempotencyKey = text(body.idempotencyKey, 80)
  if (idempotencyKey) {
    const existing = await MerchOrder.findOne({ idempotencyKey }).lean()
    if (existing) return { order: existing, reused: true }
  }

  const firstName = text(body.firstName, 80)
  const lastName = text(body.lastName, 80)
  const phone = text(body.phone, 40)
  const city = text(body.city, 80)
  const address = text(body.address, 300)
  const notes = text(body.notes, 1000)
  const fields = {}
  if (firstName.length < 2) fields.firstName = 'required'
  if (lastName.length < 2) fields.lastName = 'required'
  if (phone.length < 8) fields.phone = 'invalid'
  if (city.length < 2) fields.city = 'required'

  const delivery = (settings.deliveryMethods || []).find((item) => item.id === body.deliveryMethod && item.enabled !== false)
  if (!delivery) fields.deliveryMethod = 'invalid'
  if (delivery?.requiresAddress && address.length < 5) fields.address = 'required'

  const payment = (settings.paymentMethods || []).find((item) => item.id === (body.paymentMethod || 'cod') && item.enabled !== false)
  if (!payment) fields.paymentMethod = 'invalid'

  if (Object.keys(fields).length) {
    throw Object.assign(new Error('Invalid order'), { status: 422, expose: 'Invalid order', fields })
  }

  const { lines, subtotal } = await buildOrderLines(body.items)
  const deliveryFee = Number(delivery.fee) || 0
  const total = Math.round((subtotal + deliveryFee) * 100) / 100

  let reference = makeOrderReference()
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (!(await MerchOrder.exists({ reference }))) break
    reference = makeOrderReference()
  }

  const order = await MerchOrder.create({
    reference,
    status: 'new',
    paymentStatus: 'pending',
    paymentMethod: payment.id,
    customer: { firstName, lastName, phone, city, address, notes },
    deliveryMethod: delivery.id,
    deliveryLabel: delivery.label,
    deliveryFee,
    lines,
    subtotal,
    total,
    currency: settings.currency || 'MAD',
    stockReserved: true,
    stockReleased: false,
    idempotencyKey,
    history: [{ action: 'created', detail: `From ${ip || 'public'}`, author: 'public' }],
  })

  try {
    await reserveStock(
      lines.map((line) => ({ productId: line.productId, variantId: line.variantId, quantity: line.quantity })),
      { orderId: order._id, actor: 'public' },
    )
  } catch (error) {
    await MerchOrder.deleteOne({ _id: order._id })
    throw error
  }

  return { order, reused: false }
}

export const updateOrderStatus = async (order, nextStatus, actor) => {
  const previous = order.status
  if (previous === nextStatus) return order

  if (nextStatus === 'cancelled' && previous !== 'cancelled') {
    if (order.stockReserved && !order.stockReleased) {
      await releaseOrderStock(order, actor?.name || 'admin')
    }
  }

  if (['confirmed', 'preparing'].includes(nextStatus) && previous === 'new' && order.stockReserved) {
    await commitOrderStock(order, actor?.name || 'admin')
  }

  order.status = nextStatus
  order.history.push({ action: 'status', detail: `${previous} → ${nextStatus}`, author: actor?.name || '' })
  await order.save()
  return order
}

export { toOrder }
