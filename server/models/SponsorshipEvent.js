import mongoose from 'mongoose'

export const SPONSORSHIP_EVENT_TYPES = ['view', 'download_click', 'download', 'request']

const sponsorshipEventSchema = new mongoose.Schema(
  {
    type: { type: String, enum: SPONSORSHIP_EVENT_TYPES, required: true, index: true },
    dossier: { type: mongoose.Schema.Types.ObjectId, ref: 'SponsorshipDossier', default: null, index: true },
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'SponsorshipProject', default: null },
    day: { type: String, required: true, maxlength: 10, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
)

sponsorshipEventSchema.index({ type: 1, day: 1 })

export const SponsorshipEvent =
  mongoose.models.SponsorshipEvent || mongoose.model('SponsorshipEvent', sponsorshipEventSchema)

export const todayKey = (date = new Date()) => date.toISOString().slice(0, 10)
