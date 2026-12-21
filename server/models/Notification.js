import mongoose from 'mongoose'

const notificationSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['registration', 'partnership', 'merch_order'], default: 'registration', index: true },
    registration: { type: mongoose.Schema.Types.ObjectId, ref: 'Registration', default: null },
    partnershipRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'PartnershipRequest', default: null },
    merchOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'MerchOrder', default: null },
    name: { type: String, required: true, maxlength: 160 },
    amount: { type: Number, default: 0 },
    currency: { type: String, default: 'USD' },
    duration: { type: String, default: '' },
    offer: { type: String, default: '' },
    detail: { type: String, default: '', maxlength: 200 },
    readAt: { type: Date, default: null },
  },
  { timestamps: true },
)

notificationSchema.index({ createdAt: -1 })
notificationSchema.index({ readAt: 1 })

export const Notification = mongoose.models.Notification || mongoose.model('Notification', notificationSchema)

export const toNotification = (doc) => ({
  id: String(doc._id),
  kind: doc.kind || 'registration',
  registration: doc.registration ? String(doc.registration) : null,
  partnershipRequest: doc.partnershipRequest ? String(doc.partnershipRequest) : null,
  merchOrder: doc.merchOrder ? String(doc.merchOrder) : null,
  name: doc.name,
  amount: doc.amount ?? 0,
  currency: doc.currency || 'USD',
  duration: doc.duration || '',
  offer: doc.offer || '',
  detail: doc.detail || '',
  read: Boolean(doc.readAt),
  readAt: doc.readAt,
  createdAt: doc.createdAt,
})
