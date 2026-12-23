import mongoose from 'mongoose'

const mediaVariantSchema = new mongoose.Schema(
  {
    sourceKind: { type: String, enum: ['upload', 'static'], required: true },
    sourceId: { type: String, required: true, maxlength: 80 },
    width: { type: Number, required: true, min: 16, max: 2000 },
    format: { type: String, enum: ['webp', 'avif'], required: true },
    contentType: { type: String, required: true },
    data: { type: Buffer, required: true },
    bytes: { type: Number, required: true, min: 1 },
  },
  { timestamps: true },
)

mediaVariantSchema.index({ sourceKind: 1, sourceId: 1, width: 1, format: 1 }, { unique: true })

export const MediaVariant = mongoose.models.MediaVariant || mongoose.model('MediaVariant', mediaVariantSchema)
