import mongoose from 'mongoose'

export const SPONSORSHIP_PDF_LIMIT = 15_000_000
export const SPONSORSHIP_PDF_TYPE = 'application/pdf'

const sponsorshipFileSchema = new mongoose.Schema(
  {
    dossier: { type: mongoose.Schema.Types.ObjectId, ref: 'SponsorshipDossier', required: true, index: true },
    contentType: { type: String, enum: [SPONSORSHIP_PDF_TYPE], required: true },
    data: { type: Buffer, required: true },
    bytes: { type: Number, required: true, min: 1, max: SPONSORSHIP_PDF_LIMIT },
    originalName: { type: String, trim: true, maxlength: 180, default: '' },
    version: { type: Number, required: true, min: 1 },
    uploadedBy: { type: String, default: '', maxlength: 80 },
  },
  { timestamps: true },
)

sponsorshipFileSchema.index({ dossier: 1, version: -1 })

export const SponsorshipFile = mongoose.models.SponsorshipFile || mongoose.model('SponsorshipFile', sponsorshipFileSchema)
