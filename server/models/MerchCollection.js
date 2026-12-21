import mongoose from 'mongoose'

const merchCollectionSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', maxlength: 2000 },
    coverSrc: { type: String, default: '', maxlength: 240 },
    published: { type: Boolean, default: false, index: true },
    sort: { type: Number, default: 0 },
    publishAt: { type: Date, default: null },
  },
  { timestamps: true },
)

export const MerchCollection = mongoose.models.MerchCollection || mongoose.model('MerchCollection', merchCollectionSchema)

export const toCollection = (doc) => ({
  id: String(doc._id),
  slug: doc.slug,
  title: doc.title,
  description: doc.description || '',
  coverSrc: doc.coverSrc || '',
  published: Boolean(doc.published),
  sort: doc.sort || 0,
  publishAt: doc.publishAt,
  updatedAt: doc.updatedAt,
  createdAt: doc.createdAt,
})
