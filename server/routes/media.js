import { Router } from 'express'
import mongoose from 'mongoose'
import { dbState } from '../configs/db.js'
import { StoryImage } from '../models/StoryImage.js'
import {
  getOrCreateVariant,
  isStaticMediaFile,
  isVariantFormat,
  isVariantWidth,
  readStaticMedia,
} from '../services/imageOptimize.js'

export const mediaRouter = Router()

const sendImage = (req, res, { contentType, data, bytes }) => {
  const etag = `"${bytes}-${contentType}"`
  res.set({
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Cross-Origin-Resource-Policy': 'same-site',
    'X-Content-Type-Options': 'nosniff',
    ETag: etag,
  })
  if (req.headers['if-none-match'] === etag) return res.status(304).end()
  res.type(contentType).send(data)
}

const requestedVariant = (req) => {
  const width = Number(req.query.w)
  const format = String(req.query.fm || '')
  if (!req.query.w && !req.query.fm) return null
  if (!isVariantWidth(width) || !isVariantFormat(format)) return false
  return { width, format }
}

/** Public mission and activity photographs. Each address is a fixed upload, so browsers may cache it for good. */
mediaRouter.get('/static/:file', async (req, res, next) => {
  const file = String(req.params.file || '')
  if (!isStaticMediaFile(file)) return res.status(404).json({ error: 'Not found' })
  const variantReq = requestedVariant(req)
  if (variantReq === false) return res.status(400).json({ error: 'Invalid image variant' })
  try {
    const original = readStaticMedia(file)
    if (!original) return res.status(404).json({ error: 'Not found' })
    if (!variantReq) return sendImage(req, res, { contentType: file.endsWith('.png') ? 'image/png' : file.endsWith('.webp') ? 'image/webp' : 'image/jpeg', data: original, bytes: original.length })
    if (dbState() !== 'connected') return sendImage(req, res, { contentType: 'image/jpeg', data: original, bytes: original.length })
    const variant = await getOrCreateVariant({
      sourceKind: 'static',
      sourceId: file,
      width: variantReq.width,
      format: variantReq.format,
      original,
    })
    if (!variant) return sendImage(req, res, { contentType: file.endsWith('.png') ? 'image/png' : 'image/jpeg', data: original, bytes: original.length })
    return sendImage(req, res, variant)
  } catch (error) {
    next(error)
  }
})

mediaRouter.get('/:id', async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
  if (dbState() !== 'connected') return res.status(503).json({ error: 'Database unavailable' })
  const variantReq = requestedVariant(req)
  if (variantReq === false) return res.status(400).json({ error: 'Invalid image variant' })
  try {
    const doc = await StoryImage.findById(req.params.id).select('contentType data').lean()
    if (!doc) return res.status(404).json({ error: 'Not found' })
    const data = Buffer.isBuffer(doc.data) ? doc.data : Buffer.from(doc.data.buffer)
    if (!variantReq) return sendImage(req, res, { contentType: doc.contentType, data, bytes: data.length })
    const variant = await getOrCreateVariant({
      sourceKind: 'upload',
      sourceId: String(req.params.id),
      width: variantReq.width,
      format: variantReq.format,
      original: data,
    })
    if (!variant) return sendImage(req, res, { contentType: doc.contentType, data, bytes: data.length })
    return sendImage(req, res, variant)
  } catch (error) {
    next(error)
  }
})
