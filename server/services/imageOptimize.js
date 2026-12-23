import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MediaVariant } from '../models/MediaVariant.js'
import { StoryImage } from '../models/StoryImage.js'

export const VARIANT_WIDTHS = [32, 160, 480, 800, 1200, 1600]
export const VARIANT_FORMATS = {
  webp: 'image/webp',
  avif: 'image/avif',
}

const PREPARE_WIDTHS = [160, 480, 800, 1200]
const STATIC_FILE = /^[a-z0-9-]+\.(jpg|jpeg|png|webp)$/i
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const pending = new Map()

let sharpLoader = null
const loadSharp = async () => {
  if (!sharpLoader) {
    sharpLoader = import('sharp')
      .then((mod) => mod.default)
      .catch(() => null)
  }
  return sharpLoader
}

export const isVariantWidth = (value) => VARIANT_WIDTHS.includes(Number(value))
export const isVariantFormat = (value) => Boolean(VARIANT_FORMATS[value])
export const isStaticMediaFile = (file) => STATIC_FILE.test(file || '')

const staticCandidates = (file) => [
  path.join(ROOT, 'client', 'dist', 'media', file),
  path.join(ROOT, 'client', 'public', 'media', file),
]

export const readStaticMedia = (file) => {
  if (!isStaticMediaFile(file)) return null
  for (const candidate of staticCandidates(file)) {
    if (fs.existsSync(candidate)) return fs.readFileSync(candidate)
  }
  return null
}

const encode = async (buffer, width, format) => {
  const sharp = await loadSharp()
  if (!sharp) return null
  const image = sharp(buffer, { failOn: 'none' }).rotate()
  const meta = await image.metadata()
  const target = Math.min(width, meta.width || width)
  const resized = image.resize({ width: target, withoutEnlargement: true })
  if (format === 'avif') return resized.avif({ quality: 48, effort: 3 }).toBuffer()
  return resized.webp({ quality: width <= 160 ? 68 : 74 }).toBuffer()
}

const variantKey = (sourceKind, sourceId, width, format) => `${sourceKind}:${sourceId}:${width}:${format}`

export const getOrCreateVariant = async ({ sourceKind, sourceId, width, format, original }) => {
  if (!isVariantWidth(width) || !isVariantFormat(format) || !original?.length) return null
  const key = variantKey(sourceKind, sourceId, width, format)
  if (pending.has(key)) return pending.get(key)
  const task = (async () => {
    const existing = await MediaVariant.findOne({ sourceKind, sourceId, width, format }).lean()
    if (existing?.data) {
      const data = Buffer.isBuffer(existing.data) ? existing.data : Buffer.from(existing.data.buffer)
      return { contentType: existing.contentType, data, bytes: existing.bytes }
    }
    const data = await encode(original, width, format)
    if (!data?.length) return null
    try {
      await MediaVariant.updateOne(
        { sourceKind, sourceId, width, format },
        { $set: { contentType: VARIANT_FORMATS[format], data, bytes: data.length } },
        { upsert: true },
      )
    } catch (error) {
      if (error?.code !== 11000) throw error
    }
    return { contentType: VARIANT_FORMATS[format], data, bytes: data.length }
  })().finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}

export const prepareUploadVariants = async (id) => {
  if (!id) return
  const doc = await StoryImage.findById(id).select('data').lean()
  if (!doc?.data) return
  const original = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from(doc.data.buffer)
  for (const width of PREPARE_WIDTHS) {
    await getOrCreateVariant({ sourceKind: 'upload', sourceId: String(id), width, format: 'webp', original })
    await getOrCreateVariant({ sourceKind: 'upload', sourceId: String(id), width, format: 'avif', original })
  }
}

export const dropUploadVariants = async (ids) => {
  const sourceIds = (ids || []).map(String).filter(Boolean)
  if (!sourceIds.length) return
  await MediaVariant.deleteMany({ sourceKind: 'upload', sourceId: { $in: sourceIds } })
}
