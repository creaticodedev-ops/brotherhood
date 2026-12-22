import mongoose from 'mongoose'
import { presentAttribute, sanitizePublicCopy } from '../services/merchDisplay.js'

export const PRODUCT_KINDS = ['clothing', 'accessory', 'solidarity', 'limited', 'seasonal', 'other']

const imageSchema = new mongoose.Schema(
  {
    src: { type: String, required: true, maxlength: 240 },
    alt: { type: String, default: '', maxlength: 240 },
  },
  { _id: false },
)

const optionSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, maxlength: 40 },
    label: { type: String, required: true, maxlength: 80 },
    value: { type: String, default: '', maxlength: 80 },
    hex: { type: String, default: '', maxlength: 20 },
  },
  { _id: false },
)

const attributeSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, maxlength: 40 },
    name: { type: String, required: true, maxlength: 80 },
    kind: { type: String, enum: ['color', 'size', 'text'], default: 'text' },
    options: { type: [optionSchema], default: [] },
  },
  { _id: false },
)

const variantSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, maxlength: 40 },
    sku: { type: String, required: true, maxlength: 80 },
    attributes: { type: Map, of: String, default: {} },
    price: { type: Number, required: true, min: 0, max: 1_000_000 },
    compareAtPrice: { type: Number, default: null, min: 0, max: 1_000_000 },
    stock: { type: Number, default: 0, min: 0, max: 1_000_000 },
    reserved: { type: Number, default: 0, min: 0, max: 1_000_000 },
    available: { type: Boolean, default: true },
    images: { type: [imageSchema], default: [] },
  },
  { _id: false },
)

const merchProductSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    summary: { type: String, default: '', maxlength: 500 },
    description: { type: String, default: '', maxlength: 8000 },
    kind: { type: String, enum: PRODUCT_KINDS, default: 'other', index: true },
    category: { type: String, default: '', maxlength: 80, index: true },
    collection: { type: mongoose.Schema.Types.ObjectId, ref: 'MerchCollection', default: null, index: true },
    collectionSlug: { type: String, default: '', maxlength: 80 },
    collectionTitle: { type: String, default: '', maxlength: 140 },
    basePrice: { type: Number, required: true, min: 0, max: 1_000_000 },
    compareAtPrice: { type: Number, default: null, min: 0, max: 1_000_000 },
    currency: { type: String, default: 'MAD', maxlength: 8 },
    images: { type: [imageSchema], default: [] },
    attributes: { type: [attributeSchema], default: [] },
    variants: { type: [variantSchema], default: [] },
    sections: {
      specs: { type: String, default: '', maxlength: 4000 },
      sizeGuide: { type: String, default: '', maxlength: 4000 },
      care: { type: String, default: '', maxlength: 4000 },
      delivery: { type: String, default: '', maxlength: 4000 },
      solidarity: { type: String, default: '', maxlength: 4000 },
    },
    missionSlug: { type: String, default: '', maxlength: 80 },
    featured: { type: Boolean, default: false, index: true },
    published: { type: Boolean, default: false, index: true },
    sort: { type: Number, default: 0 },
  },
  { timestamps: true, suppressReservedKeysWarning: true },
)

merchProductSchema.index({ published: 1, sort: 1 })
merchProductSchema.index({ published: 1, basePrice: 1 })
merchProductSchema.index({ 'variants.sku': 1 })

export const MerchProduct = mongoose.models.MerchProduct || mongoose.model('MerchProduct', merchProductSchema)

const mapAttrs = (attrs) => {
  if (!attrs) return {}
  if (attrs instanceof Map) return Object.fromEntries(attrs.entries())
  return { ...attrs }
}

export const availableStock = (variant) => Math.max(0, (variant.stock || 0) - (variant.reserved || 0))

export const toProduct = (doc, { publicView = false } = {}) => {
  const variants = (doc.variants || []).map((variant) => {
    const available = availableStock(variant)
    const base = {
      id: variant.id,
      sku: variant.sku,
      attributes: mapAttrs(variant.attributes),
      price: variant.price,
      compareAtPrice: variant.compareAtPrice ?? null,
      available: variant.available !== false && available > 0,
      images: (variant.images || []).map(({ src, alt }) => ({ src, alt: alt || '' })),
    }
    if (publicView) return { ...base, stock: available }
    return { ...base, stock: variant.stock || 0, reserved: variant.reserved || 0, availableUnits: available }
  })

  return {
    id: String(doc._id),
    slug: doc.slug,
    title: doc.title,
    summary: publicView ? sanitizePublicCopy(doc.summary) : doc.summary || '',
    description: publicView ? sanitizePublicCopy(doc.description) : doc.description || '',
    kind: doc.kind || 'other',
    category: doc.category || '',
    collection: doc.collection ? String(doc.collection) : null,
    collectionSlug: doc.collectionSlug || '',
    collectionTitle: doc.collectionTitle || '',
    basePrice: doc.basePrice,
    compareAtPrice: doc.compareAtPrice ?? null,
    currency: doc.currency || 'MAD',
    images: (doc.images || []).map(({ src, alt }) => ({ src, alt: alt || '' })),
    attributes: (doc.attributes || []).map((attr) => {
      const base = {
        id: attr.id,
        name: attr.name,
        kind: attr.kind || 'text',
        options: (attr.options || []).map((opt) => ({
          id: opt.id,
          label: opt.label,
          value: opt.value || opt.id,
          hex: opt.hex || '',
        })),
      }
      return publicView ? presentAttribute(base) : base
    }),
    variants,
    sections: {
      specs: publicView ? sanitizePublicCopy(doc.sections?.specs) : doc.sections?.specs || '',
      sizeGuide: publicView ? sanitizePublicCopy(doc.sections?.sizeGuide) : doc.sections?.sizeGuide || '',
      care: publicView ? sanitizePublicCopy(doc.sections?.care) : doc.sections?.care || '',
      delivery: publicView ? sanitizePublicCopy(doc.sections?.delivery) : doc.sections?.delivery || '',
      solidarity: publicView ? sanitizePublicCopy(doc.sections?.solidarity) : doc.sections?.solidarity || '',
    },
    missionSlug: doc.missionSlug || '',
    featured: Boolean(doc.featured),
    published: Boolean(doc.published),
    sort: doc.sort || 0,
    updatedAt: doc.updatedAt,
    createdAt: doc.createdAt,
  }
}

export const toPublicProductCard = (doc) => {
  const cover = doc.images?.[0]?.src || doc.variants?.find((v) => v.images?.length)?.images?.[0]?.src || ''
  const prices = (doc.variants || []).filter((v) => v.available !== false).map((v) => v.price)
  const minPrice = prices.length ? Math.min(...prices) : doc.basePrice
  const inStock = (doc.variants || []).some((v) => v.available !== false && availableStock(v) > 0)
  return {
    id: String(doc._id),
    slug: doc.slug,
    title: doc.title,
    summary: sanitizePublicCopy(doc.summary),
    kind: doc.kind || 'other',
    category: doc.category || '',
    collectionSlug: doc.collectionSlug || '',
    collectionTitle: doc.collectionTitle || '',
    price: minPrice,
    compareAtPrice: doc.compareAtPrice ?? null,
    currency: doc.currency || 'MAD',
    cover,
    featured: Boolean(doc.featured),
    inStock,
  }
}
