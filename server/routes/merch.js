import { Router } from 'express'
import { Notification, toNotification } from '../models/Notification.js'
import { MerchCollection, toCollection } from '../models/MerchCollection.js'
import { MerchProduct, toProduct, toPublicProductCard } from '../models/MerchProduct.js'
import { toOrder } from '../models/MerchOrder.js'
import { loadMerchSettings, toMerchSettings } from '../models/MerchSettings.js'
import { publish } from '../services/adminEvents.js'
import { createMerchOrder } from '../services/merchOrders.js'

export const merchRouter = Router()

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '')

const rateBuckets = new Map()
const hitLimit = (key, max, windowMs) => {
  const now = Date.now()
  const bucket = rateBuckets.get(key) || { count: 0, reset: now + windowMs }
  if (now > bucket.reset) {
    bucket.count = 0
    bucket.reset = now + windowMs
  }
  bucket.count += 1
  rateBuckets.set(key, bucket)
  return bucket.count > max
}

merchRouter.get('/', async (req, res, next) => {
  try {
    const settings = await loadMerchSettings()
    if (settings.storeEnabled === false) return res.status(404).json({ error: 'Not found' })

    const filter = { published: true }
    const category = text(req.query.category, 80)
    const collection = text(req.query.collection, 80)
    const kind = text(req.query.kind, 40)
    const q = text(req.query.q, 80).toLowerCase()
    const availability = text(req.query.availability, 20)
    const minPrice = Number(req.query.minPrice)
    const maxPrice = Number(req.query.maxPrice)
    if (category) filter.category = category
    if (collection) filter.collectionSlug = collection
    if (kind) filter.kind = kind
    if (Number.isFinite(minPrice) || Number.isFinite(maxPrice)) {
      filter.basePrice = {}
      if (Number.isFinite(minPrice)) filter.basePrice.$gte = minPrice
      if (Number.isFinite(maxPrice)) filter.basePrice.$lte = maxPrice
    }

    let docs = await MerchProduct.find(filter).sort({ sort: 1, featured: -1, createdAt: -1 }).lean()
    if (q) {
      docs = docs.filter((doc) => [doc.title, doc.summary, doc.category, doc.collectionTitle].some((value) => String(value || '').toLowerCase().includes(q)))
    }
    let items = docs.map(toPublicProductCard)
    if (availability === 'in_stock') items = items.filter((item) => item.inStock)
    if (availability === 'out') items = items.filter((item) => !item.inStock)

    const collections = await MerchCollection.find({ published: true }).sort({ sort: 1, title: 1 }).lean()
    const categories = [...new Set(docs.map((doc) => doc.category).filter(Boolean))].sort()
    const featured = items.filter((item) => item.featured).slice(0, 8)

    res.json({
      settings: {
        storeEnabled: true,
        orderingEnabled: settings.orderingEnabled !== false,
        currency: settings.currency || 'MAD',
        checkoutNote: settings.checkoutNote || '',
        deliveryMethods: (settings.deliveryMethods || []).filter((item) => item.enabled !== false),
        paymentMethods: (settings.paymentMethods || []).filter((item) => item.enabled !== false),
        pickupLocations: settings.pickupLocations || [],
      },
      featured,
      items,
      collections: collections.map(toCollection),
      categories,
      kinds: [...new Set(docs.map((doc) => doc.kind).filter(Boolean))],
    })
  } catch (error) {
    next(error)
  }
})

merchRouter.get('/:slug', async (req, res, next) => {
  try {
    const settings = await loadMerchSettings()
    if (settings.storeEnabled === false) return res.status(404).json({ error: 'Not found' })
    const slug = text(req.params.slug, 80).toLowerCase()
    if (!SLUG.test(slug)) return res.status(404).json({ error: 'Not found' })
    const doc = await MerchProduct.findOne({ slug, published: true }).lean()
    if (!doc) return res.status(404).json({ error: 'Not found' })

    const relatedFilter = {
      published: true,
      _id: { $ne: doc._id },
      $or: [{ category: doc.category || '__none__' }, { collectionSlug: doc.collectionSlug || '__none__' }],
    }
    const related = await MerchProduct.find(relatedFilter).sort({ sort: 1, featured: -1 }).limit(6).lean()

    res.json({
      product: toProduct(doc, { publicView: true }),
      related: related.map(toPublicProductCard),
      settings: {
        orderingEnabled: settings.orderingEnabled !== false,
        currency: settings.currency || 'MAD',
        checkoutNote: settings.checkoutNote || '',
        deliveryMethods: (settings.deliveryMethods || []).filter((item) => item.enabled !== false),
        paymentMethods: (settings.paymentMethods || []).filter((item) => item.enabled !== false),
        pickupLocations: settings.pickupLocations || [],
        confirmationMessage: settings.confirmationMessage || '',
      },
    })
  } catch (error) {
    next(error)
  }
})

merchRouter.post('/orders', async (req, res, next) => {
  try {
    const ip = req.ip || 'unknown'
    if (hitLimit(`order:${ip}`, 8, 15 * 60_000)) return res.status(429).json({ error: 'Too many requests' })
    if (text(req.body?.website, 200)) return res.status(204).end()

    const { order, reused } = await createMerchOrder(req.body || {}, { ip })
    if (!reused) {
      const notification = await Notification.create({
        kind: 'merch_order',
        merchOrder: order._id,
        name: `${order.customer.firstName} ${order.customer.lastName}`,
        amount: order.total,
        currency: order.currency || 'MAD',
        duration: 'merch',
        offer: 'merch',
        detail: order.reference,
      })
      const payload = toNotification(notification)
      publish('merch_order', { notification: payload, order: toOrder(order) })
      publish('notifications', { unread: await Notification.countDocuments({ readAt: null }), item: payload })
    }
    res.status(reused ? 200 : 201).json({ order: toOrder(order, { publicView: true }) })
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.expose || error.message, fields: error.fields || {} })
    next(error)
  }
})

void toMerchSettings
