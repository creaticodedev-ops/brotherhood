import mongoose from 'mongoose'

const deliveryMethodSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, maxlength: 40 },
    label: { type: String, required: true, maxlength: 120 },
    fee: { type: Number, default: 0, min: 0, max: 100_000 },
    enabled: { type: Boolean, default: true },
    requiresAddress: { type: Boolean, default: true },
  },
  { _id: false },
)

const merchSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'merch', unique: true },
    storeEnabled: { type: Boolean, default: true },
    orderingEnabled: { type: Boolean, default: true },
    currency: { type: String, default: 'MAD', maxlength: 8 },
    contactPhone: { type: String, default: '', maxlength: 40 },
    contactWhatsApp: { type: String, default: '', maxlength: 40 },
    lowStockThreshold: { type: Number, default: 5, min: 0, max: 10_000 },
    checkoutNote: { type: String, default: '', maxlength: 2000 },
    confirmationMessage: { type: String, default: '', maxlength: 2000 },
    paymentMethods: {
      type: [
        {
          id: { type: String, maxlength: 40 },
          label: { type: String, maxlength: 120 },
          enabled: { type: Boolean, default: true },
        },
      ],
      default: [
        { id: 'cod', label: 'Cash on delivery', enabled: true },
        { id: 'manual', label: 'Manual confirmation', enabled: true },
      ],
    },
    deliveryMethods: {
      type: [deliveryMethodSchema],
      default: [
        { id: 'home', label: 'Home delivery', fee: 30, enabled: true, requiresAddress: true },
        { id: 'pickup', label: 'Local pickup', fee: 0, enabled: true, requiresAddress: false },
        { id: 'event', label: 'Event / distribution point', fee: 0, enabled: true, requiresAddress: false },
      ],
    },
    pickupLocations: { type: [String], default: [] },
  },
  { timestamps: true },
)

export const MerchSettings = mongoose.models.MerchSettings || mongoose.model('MerchSettings', merchSettingsSchema)

export const loadMerchSettings = async () => {
  let doc = await MerchSettings.findOne({ key: 'merch' })
  if (!doc) doc = await MerchSettings.create({ key: 'merch' })
  return doc
}

export const toMerchSettings = (doc) => ({
  id: String(doc._id),
  storeEnabled: doc.storeEnabled !== false,
  orderingEnabled: doc.orderingEnabled !== false,
  currency: doc.currency || 'MAD',
  contactPhone: doc.contactPhone || '',
  contactWhatsApp: doc.contactWhatsApp || '',
  lowStockThreshold: doc.lowStockThreshold ?? 5,
  checkoutNote: doc.checkoutNote || '',
  confirmationMessage: doc.confirmationMessage || '',
  paymentMethods: (doc.paymentMethods || []).map((item) => ({
    id: item.id,
    label: item.label,
    enabled: item.enabled !== false,
  })),
  deliveryMethods: (doc.deliveryMethods || []).map((item) => ({
    id: item.id,
    label: item.label,
    fee: item.fee || 0,
    enabled: item.enabled !== false,
    requiresAddress: item.requiresAddress !== false,
  })),
  pickupLocations: doc.pickupLocations || [],
  updatedAt: doc.updatedAt,
})
