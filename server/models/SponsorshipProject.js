import mongoose from 'mongoose'

export const PROJECT_SPONSORSHIP_STATUSES = ['open', 'partial', 'closed']

const imageSchema = new mongoose.Schema(
  {
    src: { type: String, required: true, maxlength: 240 },
    alt: { type: String, default: '', maxlength: 240 },
    caption: { type: String, default: '', maxlength: 400 },
  },
  { _id: false },
)

const sponsorshipProjectSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    edition: { type: String, default: '', trim: true, maxlength: 80 },
    description: { type: String, default: '', maxlength: 3000 },
    objectives: { type: [String], default: [] },
    dateLabel: { type: String, default: '', maxlength: 120 },
    location: { type: String, default: '', maxlength: 160 },
    sponsorshipStatus: { type: String, enum: PROJECT_SPONSORSHIP_STATUSES, default: 'open' },
    coverSrc: { type: String, default: '', maxlength: 240 },
    gallery: { type: [imageSchema], default: [] },
    dossier: { type: mongoose.Schema.Types.ObjectId, ref: 'SponsorshipDossier', default: null },
    dossierSlug: { type: String, default: '', maxlength: 80 },
    published: { type: Boolean, default: false, index: true },
    sort: { type: Number, default: 0 },
    year: { type: String, default: '', maxlength: 8 },
  },
  { timestamps: true },
)

sponsorshipProjectSchema.index({ published: 1, sort: 1 })

export const SponsorshipProject =
  mongoose.models.SponsorshipProject || mongoose.model('SponsorshipProject', sponsorshipProjectSchema)

export const toProject = (doc) => ({
  id: String(doc._id),
  slug: doc.slug,
  title: doc.title,
  edition: doc.edition || '',
  description: doc.description || '',
  objectives: doc.objectives || [],
  dateLabel: doc.dateLabel || '',
  location: doc.location || '',
  sponsorshipStatus: doc.sponsorshipStatus || 'open',
  coverSrc: doc.coverSrc || doc.gallery?.[0]?.src || '',
  gallery: (doc.gallery || []).map(({ src, alt, caption }) => ({ src, alt: alt || '', caption: caption || '' })),
  dossier: doc.dossier ? String(doc.dossier) : null,
  dossierSlug: doc.dossierSlug || '',
  published: Boolean(doc.published),
  sort: doc.sort || 0,
  year: doc.year || '',
  updatedAt: doc.updatedAt,
  createdAt: doc.createdAt,
})
