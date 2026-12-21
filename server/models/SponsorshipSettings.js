import mongoose from 'mongoose'

const sponsorshipSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'sponsorship', unique: true },
    contactEmail: { type: String, default: '', trim: true, maxlength: 254 },
    featuredDossier: { type: mongoose.Schema.Types.ObjectId, ref: 'SponsorshipDossier', default: null },
    peopleSupported: { type: Number, default: null, min: 0, max: 10_000_000 },
    showActiveMembers: { type: Boolean, default: false },
    activeMembersOverride: { type: Number, default: null, min: 0, max: 100_000 },
    heroImage: { type: String, default: '/media/warmth-group.jpg', maxlength: 240 },
    pageEnabled: { type: Boolean, default: true },
  },
  { timestamps: true },
)

export const SponsorshipSettings =
  mongoose.models.SponsorshipSettings || mongoose.model('SponsorshipSettings', sponsorshipSettingsSchema)

export const loadSponsorshipSettings = async () => {
  let doc = await SponsorshipSettings.findOne({ key: 'sponsorship' })
  if (!doc) doc = await SponsorshipSettings.create({ key: 'sponsorship' })
  return doc
}

export const toSponsorshipSettings = (doc) => ({
  id: String(doc._id),
  contactEmail: doc.contactEmail || '',
  featuredDossier: doc.featuredDossier ? String(doc.featuredDossier) : null,
  peopleSupported: Number.isFinite(doc.peopleSupported) ? doc.peopleSupported : null,
  showActiveMembers: Boolean(doc.showActiveMembers),
  activeMembersOverride: Number.isFinite(doc.activeMembersOverride) ? doc.activeMembersOverride : null,
  heroImage: doc.heroImage || '/media/warmth-group.jpg',
  pageEnabled: doc.pageEnabled !== false,
  updatedAt: doc.updatedAt,
})
