import express, { Router } from 'express'
import mongoose from 'mongoose'
import { recordAudit } from '../models/AuditEvent.js'
import { MerchCollection, toCollection } from '../models/MerchCollection.js'
import { MerchInventoryMovement, toMovement } from '../models/MerchInventoryMovement.js'
import { MerchOrder, ORDER_STATUSES, PAYMENT_STATUSES, toOrder } from '../models/MerchOrder.js'
import { ledgerSnapshot } from '../services/merchLedger.js'
import { correctOrderPayment, recordOrderPayment, reverseOrderPayment } from '../services/merchPayments.js'
import { MerchProduct, PRODUCT_KINDS, toProduct } from '../models/MerchProduct.js'
import { loadMerchSettings, toMerchSettings } from '../models/MerchSettings.js'
import { can, currentActor } from '../services/adminAuth.js'
import { updateOrderStatus } from '../services/merchOrders.js'
import { adjustStock } from '../services/merchStock.js'
import { isStoryImageSrc, markAttached, missingUploads, storeStoryImage, uploadIdOf } from '../services/storyMedia.js'

export const merchAdminRouter = Router()

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '')
const id = () => Math.random().toString(36).slice(2, 10)

const canAny = (actor, list) => list.some((permission) => can(actor, permission))
const MERCH_PERMS = [
  'merch.products',
  'merch.collections',
  'merch.orders',
  'merch.inventory',
  'merch.finance',
  'merch.settings',
  'merch.analytics',
]

merchAdminRouter.use(async (req, res, next) => {
  try {
    const actor = await currentActor(req)
    if (!actor) return res.status(401).json({ error: 'Unauthorized' })
    if (!canAny(actor, MERCH_PERMS)) return res.status(403).json({ error: 'Forbidden' })
    req.actor = actor
    next()
  } catch (error) {
    next(error)
  }
})

const gate = (...permissions) => (req, res, next) => (canAny(req.actor, permissions) ? next() : res.status(403).json({ error: 'Forbidden' }))

const collectImageIds = (product) => {
  const srcs = [
    ...(product.images || []).map((image) => image.src),
    ...(product.variants || []).flatMap((variant) => (variant.images || []).map((image) => image.src)),
  ]
  return [...new Set(srcs.map(uploadIdOf).filter(Boolean))]
}

const readProductBody = (body = {}) => {
  const errors = {}
  const images = (Array.isArray(body.images) ? body.images : [])
    .slice(0, 24)
    .map((image) => ({ src: text(image?.src, 240), alt: text(image?.alt, 240) }))
    .filter((image) => image.src)
  const attributes = (Array.isArray(body.attributes) ? body.attributes : []).slice(0, 8).map((attr) => ({
    id: text(attr?.id, 40) || id(),
    name: text(attr?.name, 80),
    kind: ['color', 'size', 'text'].includes(attr?.kind) ? attr.kind : 'text',
    options: (Array.isArray(attr?.options) ? attr.options : []).slice(0, 24).map((opt) => ({
      id: text(opt?.id, 40) || id(),
      label: text(opt?.label, 80),
      value: text(opt?.value, 80) || text(opt?.id, 40),
      hex: text(opt?.hex, 20),
    })),
  }))
  const variants = (Array.isArray(body.variants) ? body.variants : []).slice(0, 80).map((variant) => ({
    id: text(variant?.id, 40) || id(),
    sku: text(variant?.sku, 80),
    attributes: variant?.attributes && typeof variant.attributes === 'object' ? variant.attributes : {},
    price: Number(variant?.price),
    compareAtPrice: variant?.compareAtPrice === '' || variant?.compareAtPrice == null ? null : Number(variant.compareAtPrice),
    stock: Math.max(0, Math.round(Number(variant?.stock) || 0)),
    reserved: Math.max(0, Math.round(Number(variant?.reserved) || 0)),
    available: variant?.available !== false,
    images: (Array.isArray(variant?.images) ? variant.images : [])
      .slice(0, 8)
      .map((image) => ({ src: text(image?.src, 240), alt: text(image?.alt, 240) }))
      .filter((image) => image.src),
  }))

  const data = {
    slug: text(body.slug, 80).toLowerCase(),
    title: text(body.title, 160),
    summary: text(body.summary, 500),
    description: text(body.description, 8000),
    kind: PRODUCT_KINDS.includes(body.kind) ? body.kind : 'other',
    category: text(body.category, 80),
    collection: mongoose.isValidObjectId(body.collection) ? body.collection : null,
    collectionSlug: text(body.collectionSlug, 80).toLowerCase(),
    collectionTitle: text(body.collectionTitle, 140),
    basePrice: Number(body.basePrice),
    compareAtPrice: body.compareAtPrice === '' || body.compareAtPrice == null ? null : Number(body.compareAtPrice),
    currency: text(body.currency, 8) || 'MAD',
    images,
    attributes,
    variants,
    sections: {
      specs: text(body.sections?.specs, 4000),
      sizeGuide: text(body.sections?.sizeGuide, 4000),
      care: text(body.sections?.care, 4000),
      delivery: text(body.sections?.delivery, 4000),
      solidarity: text(body.sections?.solidarity, 4000),
    },
    missionSlug: text(body.missionSlug, 80).toLowerCase(),
    featured: Boolean(body.featured),
    published: Boolean(body.published),
    sort: Number.isFinite(Number(body.sort)) ? Math.round(Number(body.sort)) : 0,
  }

  if (!SLUG.test(data.slug)) errors.slug = 'invalid'
  if (data.title.length < 2) errors.title = 'required'
  if (!Number.isFinite(data.basePrice) || data.basePrice < 0) errors.basePrice = 'invalid'
  if (images.some((image) => !isStoryImageSrc(image.src) && !/^\/media\//.test(image.src))) errors.images = 'invalid'
  if (!variants.length) {
    data.variants = [
      {
        id: 'default',
        sku: `${data.slug || 'item'}-default`.slice(0, 80),
        attributes: {},
        price: data.basePrice || 0,
        compareAtPrice: data.compareAtPrice,
        stock: Math.max(0, Math.round(Number(body.stock) || 0)),
        reserved: 0,
        available: true,
        images: [],
      },
    ]
  }
  for (const variant of data.variants) {
    if (!variant.sku) errors.variants = 'sku'
    if (!Number.isFinite(variant.price) || variant.price < 0) errors.variants = 'price'
  }
  return { data, errors }
}

/* ── Summary ── */
merchAdminRouter.get('/summary', gate('merch.analytics', 'merch.orders', 'merch.finance', 'merch.products'), async (_req, res, next) => {
  try {
    const settings = await loadMerchSettings()
    const [products, orders, low] = await Promise.all([
      MerchProduct.find().select('title slug variants published').lean(),
      MerchOrder.find().select('status paymentStatus total createdAt plannedPaymentDate payments collectedCents').lean(),
      MerchProduct.find({ published: true }).lean(),
    ])
    const byStatus = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]))
    let pendingPayment = 0
    let confirmedPayment = 0
    let expected = 0
    let overdueBalance = 0
    for (const order of orders) {
      byStatus[order.status] = (byStatus[order.status] || 0) + 1
      const snap = ledgerSnapshot(order)
      confirmedPayment += snap.collected
      if (order.status !== 'cancelled' && snap.status !== 'refunded' && snap.status !== 'failed') {
        pendingPayment += snap.remaining
        expected += snap.remaining
        if (snap.overdue) overdueBalance += snap.remaining
      }
    }
    const threshold = settings.lowStockThreshold ?? 5
    const lowStock = []
    const outOfStock = []
    for (const product of low) {
      for (const variant of product.variants || []) {
        const available = Math.max(0, (variant.stock || 0) - (variant.reserved || 0))
        if (available <= 0) outOfStock.push({ product: product.title, sku: variant.sku, variantId: variant.id })
        else if (available <= threshold) lowStock.push({ product: product.title, sku: variant.sku, variantId: variant.id, stock: available })
      }
    }
    res.json({
      counts: {
        products: products.length,
        published: products.filter((item) => item.published).length,
        orders: orders.length,
        newOrders: byStatus.new || 0,
      },
      byStatus,
      money: {
        confirmedPayment: Math.round(confirmedPayment * 100) / 100,
        pendingPayment: Math.round(pendingPayment * 100) / 100,
        expected: Math.round(expected * 100) / 100,
        overdueBalance: Math.round(overdueBalance * 100) / 100,
        currency: settings.currency || 'MAD',
      },
      lowStock: lowStock.slice(0, 20),
      outOfStock: outOfStock.slice(0, 20),
    })
  } catch (error) {
    next(error)
  }
})

/* ── Media ── */
merchAdminRouter.post(
  '/media',
  gate('merch.products', 'merch.collections'),
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: 4_500_000 + 1024 }),
  async (req, res, next) => {
    try {
      const stored = await storeStoryImage(req.headers['content-type'], Buffer.from(req.body || []), req.actor)
      if (!stored) return res.status(422).json({ error: 'Invalid image' })
      res.status(201).json(stored)
    } catch (error) {
      next(error)
    }
  },
)

/* ── Products ── */
merchAdminRouter.get('/products', gate('merch.products', 'merch.inventory', 'merch.orders'), async (_req, res, next) => {
  try {
    const docs = await MerchProduct.find().sort({ sort: 1, title: 1 }).lean()
    res.json({ items: docs.map((doc) => toProduct(doc)) })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.post('/products', gate('merch.products'), async (req, res, next) => {
  try {
    const { data, errors } = readProductBody(req.body)
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Invalid product', fields: errors })
    if (await MerchProduct.exists({ slug: data.slug })) return res.status(409).json({ error: 'Slug already used', fields: { slug: 'duplicate' } })
    const ids = collectImageIds(data)
    if (ids.length) {
      const missing = await missingUploads(ids)
      if (missing.length) return res.status(422).json({ error: 'Invalid product', fields: { images: 'missing' } })
      await markAttached(ids)
    }
    const doc = await MerchProduct.create(data)
    await recordAudit(req.actor, 'merch.product.create', 'merch', doc._id, doc.title)
    res.status(201).json({ item: toProduct(doc) })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.patch('/products/:id', gate('merch.products'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const existing = await MerchProduct.findById(req.params.id)
    if (!existing) return res.status(404).json({ error: 'Not found' })
    const merged = { ...toProduct(existing), ...req.body, slug: req.body?.slug ?? existing.slug }
    // Preserve reserved counts from existing variants when editing stock.
    const reservedMap = Object.fromEntries((existing.variants || []).map((variant) => [variant.id, variant.reserved || 0]))
    const { data, errors } = readProductBody(merged)
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Invalid product', fields: errors })
    if (data.slug !== existing.slug && (await MerchProduct.exists({ slug: data.slug }))) {
      return res.status(409).json({ error: 'Slug already used', fields: { slug: 'duplicate' } })
    }
    data.variants = data.variants.map((variant) => ({
      ...variant,
      reserved: reservedMap[variant.id] || variant.reserved || 0,
    }))
    const ids = collectImageIds(data)
    if (ids.length) {
      const missing = await missingUploads(ids)
      if (missing.length) return res.status(422).json({ error: 'Invalid product', fields: { images: 'missing' } })
      await markAttached(ids)
    }
    Object.assign(existing, data)
    await existing.save()
    await recordAudit(req.actor, 'merch.product.update', 'merch', existing._id, existing.title)
    res.json({ item: toProduct(existing) })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.post('/products/:id/duplicate', gate('merch.products'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const source = await MerchProduct.findById(req.params.id).lean()
    if (!source) return res.status(404).json({ error: 'Not found' })
    let slug = `${source.slug}-copy`
    let n = 2
    while (await MerchProduct.exists({ slug })) {
      slug = `${source.slug}-copy-${n}`
      n += 1
    }
    const payload = {
      ...source,
      _id: undefined,
      slug,
      title: `${source.title} (copy)`,
      published: false,
      featured: false,
      variants: (source.variants || []).map((variant) => ({
        ...variant,
        id: id(),
        sku: `${variant.sku}-copy`.slice(0, 80),
        reserved: 0,
      })),
    }
    delete payload.createdAt
    delete payload.updatedAt
    const doc = await MerchProduct.create(payload)
    await recordAudit(req.actor, 'merch.product.duplicate', 'merch', doc._id, doc.title)
    res.status(201).json({ item: toProduct(doc) })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.delete('/products/:id', gate('merch.products'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await MerchProduct.findByIdAndDelete(req.params.id)
    if (!doc) return res.status(404).json({ error: 'Not found' })
    await recordAudit(req.actor, 'merch.product.delete', 'merch', doc._id, doc.title)
    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

/* ── Collections ── */
merchAdminRouter.get('/collections', gate('merch.collections', 'merch.products'), async (_req, res, next) => {
  try {
    const docs = await MerchCollection.find().sort({ sort: 1, title: 1 }).lean()
    res.json({ items: docs.map(toCollection) })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.post('/collections', gate('merch.collections'), async (req, res, next) => {
  try {
    const slug = text(req.body?.slug, 80).toLowerCase()
    const title = text(req.body?.title, 140)
    if (!SLUG.test(slug) || title.length < 2) return res.status(422).json({ error: 'Invalid collection' })
    if (await MerchCollection.exists({ slug })) return res.status(409).json({ error: 'Slug already used' })
    const coverSrc = text(req.body?.coverSrc, 240)
    const upload = uploadIdOf(coverSrc)
    if (upload) await markAttached([upload])
    const doc = await MerchCollection.create({
      slug,
      title,
      description: text(req.body?.description, 2000),
      coverSrc,
      published: Boolean(req.body?.published),
      sort: Number.isFinite(Number(req.body?.sort)) ? Math.round(Number(req.body.sort)) : 0,
    })
    await recordAudit(req.actor, 'merch.collection.create', 'merch', doc._id, doc.title)
    res.status(201).json({ item: toCollection(doc) })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.patch('/collections/:id', gate('merch.collections'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await MerchCollection.findById(req.params.id)
    if (!doc) return res.status(404).json({ error: 'Not found' })
    if (req.body?.title !== undefined) doc.title = text(req.body.title, 140)
    if (req.body?.description !== undefined) doc.description = text(req.body.description, 2000)
    if (req.body?.coverSrc !== undefined) {
      doc.coverSrc = text(req.body.coverSrc, 240)
      const upload = uploadIdOf(doc.coverSrc)
      if (upload) await markAttached([upload])
    }
    if (req.body?.published !== undefined) doc.published = Boolean(req.body.published)
    if (req.body?.sort !== undefined && Number.isFinite(Number(req.body.sort))) doc.sort = Math.round(Number(req.body.sort))
    if (req.body?.slug !== undefined) {
      const slug = text(req.body.slug, 80).toLowerCase()
      if (!SLUG.test(slug)) return res.status(422).json({ error: 'Invalid slug' })
      if (slug !== doc.slug && (await MerchCollection.exists({ slug }))) return res.status(409).json({ error: 'Slug already used' })
      doc.slug = slug
    }
    await doc.save()
    await recordAudit(req.actor, 'merch.collection.update', 'merch', doc._id, doc.title)
    res.json({ item: toCollection(doc) })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.delete('/collections/:id', gate('merch.collections'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await MerchCollection.findByIdAndDelete(req.params.id)
    if (!doc) return res.status(404).json({ error: 'Not found' })
    await MerchProduct.updateMany({ collection: doc._id }, { $set: { collection: null, collectionSlug: '', collectionTitle: '' } })
    await recordAudit(req.actor, 'merch.collection.delete', 'merch', doc._id, doc.title)
    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

/* ── Inventory ── */
merchAdminRouter.get('/inventory', gate('merch.inventory', 'merch.products'), async (_req, res, next) => {
  try {
    const products = await MerchProduct.find().sort({ title: 1 }).lean()
    const rows = []
    for (const product of products) {
      for (const variant of product.variants || []) {
        rows.push({
          productId: String(product._id),
          productTitle: product.title,
          slug: product.slug,
          variantId: variant.id,
          sku: variant.sku,
          attributes: variant.attributes instanceof Map ? Object.fromEntries(variant.attributes) : variant.attributes || {},
          stock: variant.stock || 0,
          reserved: variant.reserved || 0,
          available: Math.max(0, (variant.stock || 0) - (variant.reserved || 0)),
        })
      }
    }
    res.json({ items: rows })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.post('/inventory/adjust', gate('merch.inventory'), async (req, res, next) => {
  try {
    const productId = req.body?.productId
    const variantId = text(req.body?.variantId, 40)
    const delta = Number(req.body?.delta)
    if (!mongoose.isValidObjectId(productId) || !variantId || !Number.isFinite(delta) || delta === 0) {
      return res.status(422).json({ error: 'Invalid adjustment' })
    }
    const product = await adjustStock(productId, variantId, delta, {
      reason: 'adjustment',
      note: text(req.body?.note, 300),
      actor: req.actor?.name || '',
    })
    await recordAudit(req.actor, 'merch.inventory.adjust', 'merch', productId, `${variantId} ${delta}`)
    res.json({ item: toProduct(product) })
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.expose || error.message })
    next(error)
  }
})

merchAdminRouter.get('/inventory/movements', gate('merch.inventory'), async (req, res, next) => {
  try {
    const filter = {}
    if (mongoose.isValidObjectId(req.query.productId)) filter.product = req.query.productId
    const docs = await MerchInventoryMovement.find(filter).sort({ createdAt: -1 }).limit(200).lean()
    res.json({ items: docs.map(toMovement) })
  } catch (error) {
    next(error)
  }
})

const financeVisible = (actor) => can(actor, 'merch.finance') || can(actor, '*')

const presentAdminOrder = (doc, actor) => {
  const item = toOrder(doc)
  if (!financeVisible(actor)) {
    delete item.subtotal
    delete item.total
    delete item.deliveryFee
    delete item.collected
    delete item.remaining
    delete item.payments
    item.lines = (item.lines || []).map((line) => {
      const next = { ...line }
      delete next.unitPrice
      delete next.lineTotal
      return next
    })
  }
  return item
}

const orderFilterFromQuery = (query) => {
  const filter = {}
  if (ORDER_STATUSES.includes(query.status)) filter.status = query.status
  if (PAYMENT_STATUSES.includes(query.paymentStatus)) filter.paymentStatus = query.paymentStatus
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const windowKey = text(query.paymentWindow, 20)
  const outstanding = { $in: ['pending', 'partial'] }
  if (windowKey === 'overdue') {
    filter.paymentStatus = filter.paymentStatus || outstanding
    if (!filter.status) filter.status = { $ne: 'cancelled' }
    filter.plannedPaymentDate = { $gt: '', $lt: today }
  } else if (windowKey === 'upcoming') {
    filter.paymentStatus = filter.paymentStatus || outstanding
    filter.plannedPaymentDate = { $gt: today }
  } else if (windowKey === 'today') {
    filter.paymentStatus = filter.paymentStatus || outstanding
    filter.plannedPaymentDate = today
  }
  const planned = text(query.plannedPaymentDate, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(planned)) filter.plannedPaymentDate = planned
  const q = text(query.q, 80)
  if (q) {
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    filter.$or = [
      { reference: new RegExp(safe, 'i') },
      { 'customer.phone': new RegExp(safe, 'i') },
      { 'customer.lastName': new RegExp(safe, 'i') },
      { 'customer.firstName': new RegExp(safe, 'i') },
    ]
  }
  return filter
}

/* ── Orders ── */
merchAdminRouter.get('/orders', gate('merch.orders', 'merch.finance'), async (req, res, next) => {
  try {
    const filter = orderFilterFromQuery(req.query)
    const docs = await MerchOrder.find(filter).sort({ createdAt: -1 }).limit(300).lean()
    res.json({
      items: docs.map((doc) => presentAdminOrder(doc, req.actor)),
    })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.get('/orders/:id', gate('merch.orders', 'merch.finance'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await MerchOrder.findById(req.params.id).lean()
    if (!doc) return res.status(404).json({ error: 'Not found' })
    res.json({ item: presentAdminOrder(doc, req.actor) })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.patch('/orders/:id', gate('merch.orders'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await MerchOrder.findById(req.params.id)
    if (!doc) return res.status(404).json({ error: 'Not found' })
    if (req.body?.paymentStatus) {
      return res.status(422).json({ error: 'Payment status is derived from recorded payments' })
    }
    if (req.body?.status && ORDER_STATUSES.includes(req.body.status)) {
      await updateOrderStatus(doc, req.body.status, req.actor)
    }
    if (typeof req.body?.notes === 'string') {
      doc.notes = text(req.body.notes, 4000)
      doc.history.push({ action: 'notes', detail: 'Notes updated', author: req.actor?.name || '' })
      await doc.save()
    }
    if (typeof req.body?.note === 'string' && text(req.body.note, 300)) {
      doc.history.push({ action: 'note', detail: text(req.body.note, 300), author: req.actor?.name || '' })
      await doc.save()
    }
    await recordAudit(req.actor, 'merch.order.update', 'merch', doc._id, doc.reference)
    const fresh = await MerchOrder.findById(doc._id).lean()
    res.json({ item: presentAdminOrder(fresh || doc, req.actor) })
  } catch (error) {
    next(error)
  }
})

const paymentGate = (req, res, next) => (financeVisible(req.actor) ? next() : res.status(403).json({ error: 'Forbidden' }))

merchAdminRouter.post('/orders/:id/payments', gate('merch.orders', 'merch.finance'), paymentGate, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await recordOrderPayment(req.params.id, req.body || {}, req.actor)
    await recordAudit(req.actor, 'merch.payment.record', 'merch', doc._id, doc.reference)
    res.status(201).json({ item: presentAdminOrder(doc, req.actor) })
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.expose || error.message, fields: error.fields })
    next(error)
  }
})

merchAdminRouter.post('/orders/:id/payments/:paymentId/reverse', gate('merch.orders', 'merch.finance'), paymentGate, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await reverseOrderPayment(req.params.id, req.params.paymentId, req.body || {}, req.actor)
    await recordAudit(req.actor, 'merch.payment.reverse', 'merch', doc._id, `${doc.reference} ${req.params.paymentId}`)
    res.json({ item: presentAdminOrder(doc, req.actor) })
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.expose || error.message, fields: error.fields })
    next(error)
  }
})

merchAdminRouter.post('/orders/:id/payments/:paymentId/correct', gate('merch.orders', 'merch.finance'), paymentGate, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await correctOrderPayment(req.params.id, req.params.paymentId, req.body || {}, req.actor)
    await recordAudit(req.actor, 'merch.payment.correct', 'merch', doc._id, `${doc.reference} ${req.params.paymentId}`)
    res.json({ item: presentAdminOrder(doc, req.actor) })
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.expose || error.message, fields: error.fields })
    next(error)
  }
})

merchAdminRouter.get('/orders.csv', gate('merch.orders', 'merch.finance'), async (req, res, next) => {
  try {
    const docs = await MerchOrder.find(orderFilterFromQuery(req.query)).sort({ createdAt: -1 }).limit(2000).lean()
    const finance = financeVisible(req.actor)
    const header = finance
      ? ['reference', 'status', 'paymentStatus', 'plannedPaymentDate', 'paymentOverdue', 'customer', 'phone', 'city', 'products', 'quantity', 'total', 'collected', 'remaining', 'currency', 'createdAt']
      : ['reference', 'status', 'paymentStatus', 'plannedPaymentDate', 'paymentOverdue', 'customer', 'phone', 'city', 'products', 'quantity', 'createdAt']
    const rows = docs.map((doc) => {
      const snap = ledgerSnapshot(doc)
      const values = [
        doc.reference,
        doc.status,
        snap.status,
        doc.plannedPaymentDate || '',
        snap.overdue ? 'yes' : 'no',
        `${doc.customer.firstName} ${doc.customer.lastName}`,
        doc.customer.phone,
        doc.customer.city || '',
        (doc.lines || [])
          .map((line) => `${line.title} ×${line.quantity}${line.attributes && Object.keys(line.attributes).length ? ` (${Object.values(line.attributes).join(', ')})` : ''}`)
          .join(' | '),
        (doc.lines || []).reduce((sum, line) => sum + (Number(line.quantity) || 0), 0),
      ]
      if (finance) values.push(snap.total, snap.collected, snap.remaining, doc.currency)
      values.push(doc.createdAt?.toISOString?.() || '')
      return values.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')
    })
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="merch-orders.csv"' })
    res.send(`\uFEFF${[header.join(','), ...rows].join('\n')}`)
  } catch (error) {
    next(error)
  }
})

/* ── Settings ── */
merchAdminRouter.get('/settings', gate('merch.settings', 'merch.products'), async (_req, res, next) => {
  try {
    const doc = await loadMerchSettings()
    res.json({ settings: toMerchSettings(doc) })
  } catch (error) {
    next(error)
  }
})

merchAdminRouter.put('/settings', gate('merch.settings'), async (req, res, next) => {
  try {
    const doc = await loadMerchSettings()
    const body = req.body || {}
    if (body.storeEnabled !== undefined) doc.storeEnabled = Boolean(body.storeEnabled)
    if (body.orderingEnabled !== undefined) doc.orderingEnabled = Boolean(body.orderingEnabled)
    if (body.currency !== undefined) doc.currency = text(body.currency, 8) || 'MAD'
    if (body.contactPhone !== undefined) doc.contactPhone = text(body.contactPhone, 40)
    if (body.contactWhatsApp !== undefined) doc.contactWhatsApp = text(body.contactWhatsApp, 40)
    if (body.lowStockThreshold !== undefined) doc.lowStockThreshold = Math.max(0, Math.round(Number(body.lowStockThreshold) || 0))
    if (body.checkoutNote !== undefined) doc.checkoutNote = text(body.checkoutNote, 2000)
    if (body.confirmationMessage !== undefined) doc.confirmationMessage = text(body.confirmationMessage, 2000)
    if (Array.isArray(body.deliveryMethods)) {
      doc.deliveryMethods = body.deliveryMethods.slice(0, 10).map((item) => ({
        id: text(item.id, 40),
        label: text(item.label, 120),
        fee: Math.max(0, Number(item.fee) || 0),
        enabled: item.enabled !== false,
        requiresAddress: item.requiresAddress !== false,
      }))
    }
    if (Array.isArray(body.paymentMethods)) {
      doc.paymentMethods = body.paymentMethods.slice(0, 10).map((item) => ({
        id: text(item.id, 40),
        label: text(item.label, 120),
        enabled: item.enabled !== false,
      }))
    }
    if (Array.isArray(body.pickupLocations)) doc.pickupLocations = body.pickupLocations.map((item) => text(item, 160)).filter(Boolean).slice(0, 20)
    await doc.save()
    await recordAudit(req.actor, 'merch.settings', 'merch', doc._id, 'settings updated')
    res.json({ settings: toMerchSettings(doc) })
  } catch (error) {
    next(error)
  }
})
