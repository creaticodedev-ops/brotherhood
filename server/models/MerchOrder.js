import mongoose from 'mongoose'

import { presentPayments } from '../services/merchLedger.js'

export const ORDER_STATUSES = ['new', 'confirmed', 'preparing', 'ready', 'shipped', 'delivered', 'cancelled']
export const PAYMENT_STATUSES = ['pending', 'partial', 'confirmed', 'refunded', 'failed']

const lineSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'MerchProduct', required: true },
    variantId: { type: String, required: true, maxlength: 40 },
    slug: { type: String, required: true, maxlength: 80 },
    title: { type: String, required: true, maxlength: 160 },
    sku: { type: String, default: '', maxlength: 80 },
    attributes: { type: Map, of: String, default: {} },
    image: { type: String, default: '', maxlength: 240 },
    unitPrice: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, max: 100 },
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false },
)

const historySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, maxlength: 80 },
    detail: { type: String, default: '', maxlength: 300 },
    author: { type: String, default: '', maxlength: 80 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
)

const paymentSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, maxlength: 40 },
    amountCents: { type: Number, required: true, min: 1 },
    paidAt: { type: String, default: '', maxlength: 10 },
    method: { type: String, default: '', maxlength: 40 },
    reference: { type: String, default: '', maxlength: 80 },
    note: { type: String, default: '', maxlength: 300 },
    status: { type: String, enum: ['confirmed', 'reversed'], default: 'confirmed' },
    recordedBy: { type: String, default: '', maxlength: 80 },
    recordedAt: { type: Date, default: Date.now },
    reversedBy: { type: String, default: '', maxlength: 80 },
    reversedAt: { type: Date, default: null },
    reversalReason: { type: String, default: '', maxlength: 300 },
    idempotencyKey: { type: String, default: '', maxlength: 80 },
    correctionOf: { type: String, default: '', maxlength: 40 },
  },
  { _id: false },
)

const merchOrderSchema = new mongoose.Schema(
  {
    reference: { type: String, required: true, unique: true, maxlength: 32 },
    status: { type: String, enum: ORDER_STATUSES, default: 'new', index: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'pending', index: true },
    paymentMethod: { type: String, default: 'cod', maxlength: 40 },
    payments: { type: [paymentSchema], default: [] },
    collectedCents: { type: Number, default: 0, min: 0 },
    paymentRevision: { type: Number, default: 0, min: 0 },
    customer: {
      firstName: { type: String, required: true, maxlength: 80 },
      lastName: { type: String, required: true, maxlength: 80 },
      phone: { type: String, required: true, maxlength: 40 },
      city: { type: String, default: '', maxlength: 80 },
      address: { type: String, default: '', maxlength: 300 },
      notes: { type: String, default: '', maxlength: 1000 },
    },
    plannedPaymentDate: { type: String, default: '', maxlength: 10, index: true },
    deliveryMethod: { type: String, default: 'none', maxlength: 40 },
    deliveryLabel: { type: String, default: '', maxlength: 120 },
    deliveryFee: { type: Number, default: 0, min: 0 },
    lines: { type: [lineSchema], default: [] },
    subtotal: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'MAD', maxlength: 8 },
    stockReserved: { type: Boolean, default: true },
    stockReleased: { type: Boolean, default: false },
    notes: { type: String, default: '', maxlength: 4000 },
    history: { type: [historySchema], default: [] },
    idempotencyKey: { type: String, default: '', maxlength: 80, index: true },
  },
  { timestamps: true },
)

merchOrderSchema.index({ createdAt: -1 })
merchOrderSchema.index({ 'customer.phone': 1 })
merchOrderSchema.index({ status: 1, createdAt: -1 })

export const MerchOrder = mongoose.models.MerchOrder || mongoose.model('MerchOrder', merchOrderSchema)

const mapAttrs = (attrs) => {
  if (!attrs) return {}
  if (attrs instanceof Map) return Object.fromEntries(attrs.entries())
  return { ...attrs }
}

export const toOrder = (doc, { publicView = false } = {}) => {
  const base = {
    id: String(doc._id),
    reference: doc.reference,
    status: doc.status,
    paymentStatus: doc.paymentStatus,
    paymentMethod: doc.paymentMethod,
    plannedPaymentDate: doc.plannedPaymentDate || '',
    deliveryMethod: doc.deliveryMethod,
    deliveryLabel: doc.deliveryLabel || '',
    deliveryFee: doc.deliveryFee || 0,
    lines: (doc.lines || []).map((line) => ({
      productId: String(line.productId),
      variantId: line.variantId,
      slug: line.slug,
      title: line.title,
      sku: line.sku || '',
      attributes: mapAttrs(line.attributes),
      image: line.image || '',
      unitPrice: line.unitPrice,
      quantity: line.quantity,
      lineTotal: line.lineTotal,
    })),
    subtotal: doc.subtotal,
    total: doc.total,
    currency: doc.currency || 'MAD',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }
  if (publicView) {
    return {
      ...base,
      customer: {
        firstName: doc.customer.firstName,
        lastName: doc.customer.lastName,
        city: doc.customer.city || '',
      },
      plannedPaymentDate: doc.plannedPaymentDate || '',
    }
  }
  const ledger = presentPayments(doc)
  return {
    ...base,
    paymentStatus: ledger.paymentStatus,
    collected: ledger.collected,
    remaining: ledger.remaining,
    paymentOverdue: ledger.paymentOverdue,
    payments: ledger.payments,
    customer: { ...doc.customer },
    notes: doc.notes || '',
    stockReserved: Boolean(doc.stockReserved),
    stockReleased: Boolean(doc.stockReleased),
    history: (doc.history || []).map((entry) => ({
      action: entry.action,
      detail: entry.detail || '',
      author: entry.author || '',
      createdAt: entry.createdAt,
    })),
  }
}
