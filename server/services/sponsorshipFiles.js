import mongoose from 'mongoose'
import { SponsorshipDossier } from '../models/SponsorshipDossier.js'
import { SPONSORSHIP_PDF_LIMIT, SPONSORSHIP_PDF_TYPE, SponsorshipFile } from '../models/SponsorshipFile.js'

const ID = /^[a-f0-9]{24}$/i

const asBuffer = (value) => {
  if (Buffer.isBuffer(value)) return value
  if (value?.buffer) return Buffer.from(value.buffer)
  return Buffer.from(value || [])
}

export const pdfSignatureOk = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5 || buffer.length > SPONSORSHIP_PDF_LIMIT) return false
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-'
}

export const sanitizeFileName = (name) =>
  String(name || 'dossier.pdf')
    .replace(/[^\w.\- ()[\]]+/g, '_')
    .replace(/\.+/g, '.')
    .slice(0, 180) || 'dossier.pdf'

/** Store a new PDF version for a dossier. Public slug stays unchanged. */
export const storeDossierPdf = async (dossierId, buffer, originalName, actor) => {
  const id = String(dossierId || '')
  if (!ID.test(id) || !pdfSignatureOk(buffer)) {
    throw Object.assign(new Error('Invalid PDF'), { status: 422, expose: 'Invalid PDF' })
  }
  const dossier = await SponsorshipDossier.findById(id)
  if (!dossier) throw Object.assign(new Error('Dossier not found'), { status: 404, expose: 'Dossier not found' })

  const version = (dossier.currentVersion || 0) + 1
  const file = await SponsorshipFile.create({
    dossier: dossier._id,
    contentType: SPONSORSHIP_PDF_TYPE,
    data: buffer,
    bytes: buffer.length,
    originalName: sanitizeFileName(originalName),
    version,
    uploadedBy: actor?.name || '',
  })

  const previous = dossier.currentFile
  dossier.currentFile = file._id
  dossier.currentVersion = version
  dossier.versionHistory = [
    {
      version,
      fileId: file._id,
      originalName: file.originalName,
      bytes: file.bytes,
      uploadedAt: file.createdAt,
      uploadedBy: file.uploadedBy,
    },
    ...(dossier.versionHistory || []),
  ].slice(0, 40)
  await dossier.save()

  // Keep previous binary for version history; only purge orphans with no history entry.
  if (previous && mongoose.isValidObjectId(previous)) {
    const kept = (dossier.versionHistory || []).some((entry) => String(entry.fileId) === String(previous))
    if (!kept) await SponsorshipFile.deleteOne({ _id: previous })
  }

  return { file, dossier }
}

export const readDossierPdf = async (dossierId, { version } = {}) => {
  const id = String(dossierId || '')
  if (!ID.test(id)) return null
  const dossier = await SponsorshipDossier.findById(id).select('currentFile versionHistory').lean()
  if (!dossier) return null

  let fileId = dossier.currentFile
  if (version != null) {
    const entry = (dossier.versionHistory || []).find((item) => item.version === Number(version))
    if (!entry) return null
    fileId = entry.fileId
  }
  if (!fileId) return null

  const doc = await SponsorshipFile.findById(fileId).select('contentType data bytes originalName version').lean()
  if (!doc) return null
  const data = asBuffer(doc.data)
  if (!pdfSignatureOk(data)) return null
  return {
    contentType: doc.contentType,
    data,
    bytes: doc.bytes,
    originalName: doc.originalName || 'dossier.pdf',
    version: doc.version,
  }
}

export const deleteDossierFiles = async (dossierId) => {
  const id = String(dossierId || '')
  if (!ID.test(id)) return
  await SponsorshipFile.deleteMany({ dossier: id })
}
