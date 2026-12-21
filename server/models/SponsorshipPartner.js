import mongoose from 'mongoose'

export const PARTNER_TYPES = ['corporate', 'institution', 'media', 'community', 'other']

const sponsorshipPartnerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    logoSrc: { type: String, default: '', maxlength: 240 },
    type: { type: String, enum: PARTNER_TYPES, default: 'corporate' },
    website: { type: String, default: '', maxlength: 300 },
    projects: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SponsorshipProject' }],
    visible: { type: Boolean, default: false, index: true },
    history: { type: String, default: '', maxlength: 2000 },
    sort: { type: Number, default: 0 },
  },
  { timestamps: true },
)

export const SponsorshipPartner =
  mongoose.models.SponsorshipPartner || mongoose.model('SponsorshipPartner', sponsorshipPartnerSchema)

export const toPartner = (doc) => ({
  id: String(doc._id),
  name: doc.name,
  logoSrc: doc.logoSrc || '',
  type: doc.type || 'corporate',
  website: doc.website || '',
  projects: (doc.projects || []).map((id) => String(id)),
  visible: Boolean(doc.visible),
  history: doc.history || '',
  sort: doc.sort || 0,
  updatedAt: doc.updatedAt,
  createdAt: doc.createdAt,
})
