import mongoose from 'mongoose'

export const MOVEMENT_REASONS = ['adjustment', 'order_reserve', 'order_commit', 'order_release', 'restock', 'correction']

const movementSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'MerchProduct', required: true, index: true },
    variantId: { type: String, required: true, maxlength: 40 },
    sku: { type: String, default: '', maxlength: 80 },
    delta: { type: Number, required: true },
    stockAfter: { type: Number, required: true },
    reservedAfter: { type: Number, default: 0 },
    reason: { type: String, enum: MOVEMENT_REASONS, required: true },
    note: { type: String, default: '', maxlength: 300 },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'MerchOrder', default: null },
    actor: { type: String, default: '', maxlength: 80 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

movementSchema.index({ createdAt: -1 })

export const MerchInventoryMovement =
  mongoose.models.MerchInventoryMovement || mongoose.model('MerchInventoryMovement', movementSchema)

export const toMovement = (doc) => ({
  id: String(doc._id),
  product: String(doc.product),
  variantId: doc.variantId,
  sku: doc.sku || '',
  delta: doc.delta,
  stockAfter: doc.stockAfter,
  reservedAfter: doc.reservedAfter || 0,
  reason: doc.reason,
  note: doc.note || '',
  order: doc.order ? String(doc.order) : null,
  actor: doc.actor || '',
  createdAt: doc.createdAt,
})
