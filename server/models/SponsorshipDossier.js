import mongoose from 'mongoose'

export const DOSSIER_STATUSES = ['draft', 'published', 'archived']

const versionEntrySchema = new mongoose.Schema(
  {
    version: { type: Number, required: true },
    fileId: { type: mongoose.Schema.Types.ObjectId, ref: 'SponsorshipFile', required: true },
    originalName: { type: String, default: '', maxlength: 180 },
    bytes: { type: Number, default: 0 },
    uploadedAt: { type: Date, default: Date.now },
    uploadedBy: { type: String, default: '', maxlength: 80 },
  },
  { _id: false },
)

const sponsorshipDossierSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', maxlength: 2000 },
    edition: { type: String, default: '', trim: true, maxlength: 80 },
    year: { type: String, default: '', maxlength: 8 },
    projectName: { type: String, default: '', trim: true, maxlength: 140 },
    status: { type: String, enum: DOSSIER_STATUSES, default: 'draft', index: true },
    coverSrc: { type: String, default: '', maxlength: 240 },
    sort: { type: Number, default: 0 },
    featured: { type: Boolean, default: false },
    publishedAt: { type: Date, default: null },
    currentFile: { type: mongoose.Schema.Types.ObjectId, ref: 'SponsorshipFile', default: null },
    currentVersion: { type: Number, default: 0 },
    versionHistory: { type: [versionEntrySchema], default: [] },
    views: { type: Number, default: 0 },
    downloadClicks: { type: Number, default: 0 },
    downloads: { type: Number, default: 0 },
  },
  { timestamps: true },
)

sponsorshipDossierSchema.index({ status: 1, sort: 1, year: -1 })

export const SponsorshipDossier =
  mongoose.models.SponsorshipDossier || mongoose.model('SponsorshipDossier', sponsorshipDossierSchema)

export const toDossier = (doc, { includePrivate = false } = {}) => {
  const base = {
    id: String(doc._id),
    slug: doc.slug,
    title: doc.title,
    description: doc.description || '',
    edition: doc.edition || '',
    year: doc.year || '',
    projectName: doc.projectName || '',
    status: doc.status,
    coverSrc: doc.coverSrc || '',
    sort: doc.sort || 0,
    featured: Boolean(doc.featured),
    publishedAt: doc.publishedAt,
    currentVersion: doc.currentVersion || 0,
    hasPdf: Boolean(doc.currentFile),
    views: doc.views || 0,
    downloadClicks: doc.downloadClicks || 0,
    downloads: doc.downloads || 0,
    updatedAt: doc.updatedAt,
    createdAt: doc.createdAt,
  }
  if (!includePrivate) return base
  return {
    ...base,
    currentFile: doc.currentFile ? String(doc.currentFile) : null,
    versionHistory: (doc.versionHistory || []).map((entry) => ({
      version: entry.version,
      fileId: String(entry.fileId),
      originalName: entry.originalName || '',
      bytes: entry.bytes || 0,
      uploadedAt: entry.uploadedAt,
      uploadedBy: entry.uploadedBy || '',
    })),
  }
}

export const toPublicDossier = (doc) => ({
  id: String(doc._id),
  slug: doc.slug,
  title: doc.title,
  description: doc.description || '',
  edition: doc.edition || '',
  year: doc.year || '',
  projectName: doc.projectName || '',
  coverSrc: doc.coverSrc || '',
  featured: Boolean(doc.featured),
  publishedAt: doc.publishedAt,
  currentVersion: doc.currentVersion || 0,
  hasPdf: Boolean(doc.currentFile),
})
