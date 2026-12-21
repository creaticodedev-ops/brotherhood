import express, { Router } from 'express'
import mongoose from 'mongoose'
import { recordAudit } from '../models/AuditEvent.js'
import { COLLABORATION_TYPES, PartnershipRequest, REQUEST_STATUSES, toRequest } from '../models/PartnershipRequest.js'
import { DOSSIER_STATUSES, SponsorshipDossier, toDossier } from '../models/SponsorshipDossier.js'
import { SponsorshipEvent } from '../models/SponsorshipEvent.js'
import { SPONSORSHIP_PDF_LIMIT } from '../models/SponsorshipFile.js'
import { PARTNER_TYPES, SponsorshipPartner, toPartner } from '../models/SponsorshipPartner.js'
import { PROJECT_SPONSORSHIP_STATUSES, SponsorshipProject, toProject } from '../models/SponsorshipProject.js'
import { loadSponsorshipSettings, toSponsorshipSettings } from '../models/SponsorshipSettings.js'
import { can, currentActor } from '../services/adminAuth.js'
import { deleteDossierFiles, readDossierPdf, storeDossierPdf } from '../services/sponsorshipFiles.js'
import { buildImpact } from '../services/sponsorshipImpact.js'
import { isStoryImageSrc, markAttached, missingUploads, storeStoryImage, uploadIdOf } from '../services/storyMedia.js'

export const sponsorshipAdminRouter = Router()

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '')
const publicSiteUrl = () => String(process.env.PUBLIC_SITE_URL || process.env.ADMIN_APP_URL || 'https://www.brotherhood07.com').replace(/\/+$/, '')

const canManage = (actor) => can(actor, 'sponsorship.manage')
const canRequests = (actor) => can(actor, 'sponsorship.manage') || can(actor, 'sponsorship.requests')

sponsorshipAdminRouter.use(async (req, res, next) => {
  try {
    const actor = await currentActor(req)
    if (!actor) return res.status(401).json({ error: 'Unauthorized' })
    if (!canRequests(actor)) return res.status(403).json({ error: 'Forbidden' })
    req.actor = actor
    next()
  } catch (error) {
    next(error)
  }
})

const requireManage = (req, res, next) => (canManage(req.actor) ? next() : res.status(403).json({ error: 'Forbidden' }))

const readDossierBody = (body = {}) => {
  const errors = {}
  const data = {
    slug: text(body.slug, 80).toLowerCase(),
    title: text(body.title, 160),
    description: text(body.description, 2000),
    edition: text(body.edition, 80),
    year: text(body.year, 8),
    projectName: text(body.projectName, 140),
    status: DOSSIER_STATUSES.includes(body.status) ? body.status : 'draft',
    coverSrc: text(body.coverSrc, 240),
    sort: Number.isFinite(Number(body.sort)) ? Math.max(0, Math.min(99999, Math.round(Number(body.sort)))) : 0,
    featured: Boolean(body.featured),
  }
  if (!SLUG.test(data.slug)) errors.slug = 'invalid'
  if (data.title.length < 2) errors.title = 'required'
  if (data.year && !/^\d{4}$/.test(data.year)) errors.year = 'invalid'
  if (data.coverSrc && !isStoryImageSrc(data.coverSrc) && !/^\/media\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/.test(data.coverSrc)) {
    errors.coverSrc = 'invalid'
  }
  return { data, errors }
}

const readProjectBody = (body = {}) => {
  const errors = {}
  const gallery = (Array.isArray(body.gallery) ? body.gallery : []).slice(0, 24).map((image) => ({
    src: text(image?.src, 240),
    alt: text(image?.alt, 240),
    caption: text(image?.caption, 400),
  }))
  const data = {
    slug: text(body.slug, 80).toLowerCase(),
    title: text(body.title, 160),
    edition: text(body.edition, 80),
    description: text(body.description, 3000),
    objectives: (Array.isArray(body.objectives) ? body.objectives : [])
      .map((item) => text(item, 240))
      .filter(Boolean)
      .slice(0, 12),
    dateLabel: text(body.dateLabel, 120),
    location: text(body.location, 160),
    sponsorshipStatus: PROJECT_SPONSORSHIP_STATUSES.includes(body.sponsorshipStatus) ? body.sponsorshipStatus : 'open',
    coverSrc: text(body.coverSrc, 240),
    gallery,
    dossier: mongoose.isValidObjectId(body.dossier) ? body.dossier : null,
    dossierSlug: text(body.dossierSlug, 80).toLowerCase(),
    published: Boolean(body.published),
    sort: Number.isFinite(Number(body.sort)) ? Math.max(0, Math.min(99999, Math.round(Number(body.sort)))) : 0,
    year: text(body.year, 8),
  }
  if (!SLUG.test(data.slug)) errors.slug = 'invalid'
  if (data.title.length < 2) errors.title = 'required'
  if (data.year && !/^\d{4}$/.test(data.year)) errors.year = 'invalid'
  if (data.coverSrc && !isStoryImageSrc(data.coverSrc) && !/^\/media\//.test(data.coverSrc)) errors.coverSrc = 'invalid'
  if (gallery.some((image) => image.src && !isStoryImageSrc(image.src) && !/^\/media\//.test(image.src))) errors.gallery = 'invalid'
  return { data, errors }
}

const projectUploadIds = (data) =>
  [...new Set([data.coverSrc, ...(data.gallery || []).map((image) => image.src)].map(uploadIdOf).filter(Boolean))]

/* ── Overview / analytics ── */

sponsorshipAdminRouter.get('/summary', async (_req, res, next) => {
  try {
    const [dossiers, projects, partners, requestsNew, requestsConfirmed, impact] = await Promise.all([
      SponsorshipDossier.countDocuments(),
      SponsorshipProject.countDocuments({ published: true }),
      SponsorshipPartner.countDocuments({ visible: true }),
      PartnershipRequest.countDocuments({ status: 'new' }),
      PartnershipRequest.countDocuments({ status: 'confirmed' }),
      buildImpact(),
    ])
    const top = await SponsorshipDossier.find().sort({ views: -1 }).limit(5).select('title slug views downloads downloadClicks status').lean()
    res.json({
      counts: { dossiers, projects, partners, requestsNew, requestsConfirmed },
      impact: impact.metrics,
      topDossiers: top.map((doc) => ({
        id: String(doc._id),
        title: doc.title,
        slug: doc.slug,
        views: doc.views || 0,
        downloads: doc.downloads || 0,
        downloadClicks: doc.downloadClicks || 0,
        status: doc.status,
      })),
    })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.get('/analytics', requireManage, async (_req, res, next) => {
  try {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const [byType, byDay, dossiers] = await Promise.all([
      SponsorshipEvent.aggregate([{ $match: { createdAt: { $gte: since } } }, { $group: { _id: '$type', count: { $sum: 1 } } }]),
      SponsorshipEvent.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { day: '$day', type: '$type' }, count: { $sum: 1 } } },
        { $sort: { '_id.day': 1 } },
      ]),
      SponsorshipDossier.find().sort({ views: -1 }).select('title slug views downloads downloadClicks status').lean(),
    ])
    res.json({
      byType: Object.fromEntries(byType.map((row) => [row._id, row.count])),
      byDay: byDay.map((row) => ({ day: row._id.day, type: row._id.type, count: row.count })),
      dossiers: dossiers.map((doc) => ({
        id: String(doc._id),
        title: doc.title,
        slug: doc.slug,
        views: doc.views || 0,
        downloads: doc.downloads || 0,
        downloadClicks: doc.downloadClicks || 0,
        status: doc.status,
      })),
      note: 'downloads counts completed PDF responses; downloadClicks counts download-button presses.',
    })
  } catch (error) {
    next(error)
  }
})

/* ── Settings ── */

sponsorshipAdminRouter.get('/settings', requireManage, async (_req, res, next) => {
  try {
    const doc = await loadSponsorshipSettings()
    res.json({ settings: toSponsorshipSettings(doc) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.put('/settings', requireManage, async (req, res, next) => {
  try {
    const doc = await loadSponsorshipSettings()
    const body = req.body || {}
    if (body.contactEmail !== undefined) {
      const email = text(body.contactEmail, 254).toLowerCase()
      if (email && !EMAIL.test(email)) return res.status(422).json({ error: 'Invalid email', fields: { contactEmail: 'invalid' } })
      doc.contactEmail = email
    }
    if (body.featuredDossier !== undefined) {
      doc.featuredDossier = mongoose.isValidObjectId(body.featuredDossier) ? body.featuredDossier : null
    }
    if (body.peopleSupported !== undefined) {
      const n = body.peopleSupported === null || body.peopleSupported === '' ? null : Number(body.peopleSupported)
      doc.peopleSupported = n == null || Number.isNaN(n) ? null : Math.max(0, Math.min(10_000_000, Math.round(n)))
    }
    if (body.showActiveMembers !== undefined) doc.showActiveMembers = Boolean(body.showActiveMembers)
    if (body.activeMembersOverride !== undefined) {
      const n = body.activeMembersOverride === null || body.activeMembersOverride === '' ? null : Number(body.activeMembersOverride)
      doc.activeMembersOverride = n == null || Number.isNaN(n) ? null : Math.max(0, Math.min(100_000, Math.round(n)))
    }
    if (body.heroImage !== undefined) {
      const src = text(body.heroImage, 240)
      if (src && !isStoryImageSrc(src) && !/^\/media\//.test(src)) return res.status(422).json({ error: 'Invalid image' })
      doc.heroImage = src || '/media/warmth-group.jpg'
      const uploadId = uploadIdOf(doc.heroImage)
      if (uploadId) await markAttached([uploadId])
    }
    if (body.pageEnabled !== undefined) doc.pageEnabled = Boolean(body.pageEnabled)
    await doc.save()
    await recordAudit(req.actor, 'sponsorship.settings', 'sponsorship', doc._id, 'settings updated')
    res.json({ settings: toSponsorshipSettings(doc) })
  } catch (error) {
    next(error)
  }
})

/* ── Media upload (covers / logos) ── */

sponsorshipAdminRouter.post(
  '/media',
  requireManage,
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: 4_500_000 + 1024 }),
  async (req, res, next) => {
    try {
      const type = req.headers['content-type']
      const stored = await storeStoryImage(type, Buffer.from(req.body || []), req.actor)
      if (!stored) return res.status(422).json({ error: 'Invalid image' })
      res.status(201).json(stored)
    } catch (error) {
      next(error)
    }
  },
)

/* ── Dossiers ── */

sponsorshipAdminRouter.get('/dossiers', requireManage, async (_req, res, next) => {
  try {
    const docs = await SponsorshipDossier.find().sort({ sort: 1, year: -1, createdAt: -1 }).lean()
    res.json({ items: docs.map((doc) => toDossier(doc, { includePrivate: true })) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.post('/dossiers', requireManage, async (req, res, next) => {
  try {
    const { data, errors } = readDossierBody(req.body)
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Invalid dossier', fields: errors })
    if (await SponsorshipDossier.exists({ slug: data.slug })) return res.status(409).json({ error: 'Slug already used', fields: { slug: 'duplicate' } })
    const uploadId = uploadIdOf(data.coverSrc)
    if (uploadId) {
      const missing = await missingUploads([uploadId])
      if (missing.length) return res.status(422).json({ error: 'Invalid dossier', fields: { coverSrc: 'missing' } })
      await markAttached([uploadId])
    }
    if (data.status === 'published') data.publishedAt = new Date()
    const doc = await SponsorshipDossier.create(data)
    if (data.featured) {
      await SponsorshipDossier.updateMany({ _id: { $ne: doc._id } }, { $set: { featured: false } })
      const settings = await loadSponsorshipSettings()
      settings.featuredDossier = doc._id
      await settings.save()
    }
    await recordAudit(req.actor, 'sponsorship.dossier.create', 'sponsorship', doc._id, doc.title)
    res.status(201).json({ item: toDossier(doc.toObject(), { includePrivate: true }) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.patch('/dossiers/:id', requireManage, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await SponsorshipDossier.findById(req.params.id)
    if (!doc) return res.status(404).json({ error: 'Not found' })
    const { data, errors } = readDossierBody({ ...toDossier(doc.toObject(), { includePrivate: true }), ...req.body, slug: req.body?.slug ?? doc.slug })
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Invalid dossier', fields: errors })
    if (data.slug !== doc.slug && (await SponsorshipDossier.exists({ slug: data.slug }))) {
      return res.status(409).json({ error: 'Slug already used', fields: { slug: 'duplicate' } })
    }
    const uploadId = uploadIdOf(data.coverSrc)
    if (uploadId) {
      const missing = await missingUploads([uploadId])
      if (missing.length) return res.status(422).json({ error: 'Invalid dossier', fields: { coverSrc: 'missing' } })
      await markAttached([uploadId])
    }
    const wasPublished = doc.status === 'published'
    Object.assign(doc, data)
    if (data.status === 'published' && !wasPublished) doc.publishedAt = new Date()
    if (data.status !== 'published') doc.publishedAt = doc.publishedAt
    await doc.save()
    if (data.featured) {
      await SponsorshipDossier.updateMany({ _id: { $ne: doc._id } }, { $set: { featured: false } })
      const settings = await loadSponsorshipSettings()
      settings.featuredDossier = doc._id
      await settings.save()
    }
    await recordAudit(req.actor, 'sponsorship.dossier.update', 'sponsorship', doc._id, doc.title)
    res.json({ item: toDossier(doc.toObject(), { includePrivate: true }) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.put('/dossiers/order', requireManage, async (req, res, next) => {
  try {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter((id) => mongoose.isValidObjectId(id)).slice(0, 200)
    await Promise.all(ids.map((id, index) => SponsorshipDossier.updateOne({ _id: id }, { $set: { sort: index } })))
    await recordAudit(req.actor, 'sponsorship.dossier.order', 'sponsorship', '', `${ids.length} items`)
    res.json({ ok: true })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.delete('/dossiers/:id', requireManage, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await SponsorshipDossier.findByIdAndDelete(req.params.id)
    if (!doc) return res.status(404).json({ error: 'Not found' })
    await deleteDossierFiles(doc._id)
    await recordAudit(req.actor, 'sponsorship.dossier.delete', 'sponsorship', doc._id, doc.title)
    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.post(
  '/dossiers/:id/pdf',
  requireManage,
  express.raw({ type: ['application/pdf'], limit: SPONSORSHIP_PDF_LIMIT + 1024 }),
  async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
      const buffer = Buffer.from(req.body || [])
      const name = String(req.headers['x-file-name'] || 'dossier.pdf').slice(0, 180)
      const { file, dossier } = await storeDossierPdf(req.params.id, buffer, name, req.actor)
      await recordAudit(req.actor, 'sponsorship.dossier.pdf', 'sponsorship', dossier._id, `v${file.version} ${file.originalName}`)
      res.status(201).json({
        item: toDossier(dossier.toObject(), { includePrivate: true }),
        file: { version: file.version, bytes: file.bytes, originalName: file.originalName },
      })
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.expose || error.message })
      next(error)
    }
  },
)

sponsorshipAdminRouter.get('/dossiers/:id/pdf', requireManage, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const version = req.query.version ? Number(req.query.version) : undefined
    const file = await readDossierPdf(req.params.id, { version })
    if (!file) return res.status(404).json({ error: 'Not found' })
    res.set({
      'Content-Type': file.contentType,
      'Content-Length': String(file.bytes),
      'Content-Disposition': `inline; filename="${file.originalName.replace(/"/g, '')}"`,
      'Cache-Control': 'private, no-store',
    })
    res.send(file.data)
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.get('/dossiers/:id/share', requireManage, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await SponsorshipDossier.findById(req.params.id).lean()
    if (!doc) return res.status(404).json({ error: 'Not found' })
    const url = `${publicSiteUrl()}/sponsorship/dossiers/${doc.slug}`
    res.json({ url, slug: doc.slug, title: doc.title, status: doc.status })
  } catch (error) {
    next(error)
  }
})

/* ── Projects ── */

sponsorshipAdminRouter.get('/projects', requireManage, async (_req, res, next) => {
  try {
    const docs = await SponsorshipProject.find().sort({ sort: 1, createdAt: -1 }).lean()
    res.json({ items: docs.map(toProject) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.post('/projects', requireManage, async (req, res, next) => {
  try {
    const { data, errors } = readProjectBody(req.body)
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Invalid project', fields: errors })
    if (await SponsorshipProject.exists({ slug: data.slug })) return res.status(409).json({ error: 'Slug already used', fields: { slug: 'duplicate' } })
    const ids = projectUploadIds(data)
    if (ids.length) {
      const missing = await missingUploads(ids)
      if (missing.length) return res.status(422).json({ error: 'Invalid project', fields: { gallery: 'missing' } })
      await markAttached(ids)
    }
    if (!data.coverSrc && data.gallery[0]) data.coverSrc = data.gallery[0].src
    const doc = await SponsorshipProject.create(data)
    await recordAudit(req.actor, 'sponsorship.project.create', 'sponsorship', doc._id, doc.title)
    res.status(201).json({ item: toProject(doc) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.patch('/projects/:id', requireManage, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const existing = await SponsorshipProject.findById(req.params.id)
    if (!existing) return res.status(404).json({ error: 'Not found' })
    const { data, errors } = readProjectBody({ ...toProject(existing), ...req.body, slug: req.body?.slug ?? existing.slug })
    if (Object.keys(errors).length) return res.status(422).json({ error: 'Invalid project', fields: errors })
    if (data.slug !== existing.slug && (await SponsorshipProject.exists({ slug: data.slug }))) {
      return res.status(409).json({ error: 'Slug already used', fields: { slug: 'duplicate' } })
    }
    const ids = projectUploadIds(data)
    if (ids.length) {
      const missing = await missingUploads(ids)
      if (missing.length) return res.status(422).json({ error: 'Invalid project', fields: { gallery: 'missing' } })
      await markAttached(ids)
    }
    if (!data.coverSrc && data.gallery[0]) data.coverSrc = data.gallery[0].src
    Object.assign(existing, data)
    await existing.save()
    await recordAudit(req.actor, 'sponsorship.project.update', 'sponsorship', existing._id, existing.title)
    res.json({ item: toProject(existing) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.put('/projects/order', requireManage, async (req, res, next) => {
  try {
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter((id) => mongoose.isValidObjectId(id)).slice(0, 200)
    await Promise.all(ids.map((id, index) => SponsorshipProject.updateOne({ _id: id }, { $set: { sort: index } })))
    res.json({ ok: true })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.delete('/projects/:id', requireManage, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await SponsorshipProject.findByIdAndDelete(req.params.id)
    if (!doc) return res.status(404).json({ error: 'Not found' })
    await recordAudit(req.actor, 'sponsorship.project.delete', 'sponsorship', doc._id, doc.title)
    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

/* ── Partners ── */

sponsorshipAdminRouter.get('/partners', requireManage, async (_req, res, next) => {
  try {
    const docs = await SponsorshipPartner.find().sort({ sort: 1, name: 1 }).lean()
    res.json({ items: docs.map(toPartner) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.post('/partners', requireManage, async (req, res, next) => {
  try {
    const name = text(req.body?.name, 140)
    if (name.length < 2) return res.status(422).json({ error: 'Invalid partner', fields: { name: 'required' } })
    const logoSrc = text(req.body?.logoSrc, 240)
    if (logoSrc && !isStoryImageSrc(logoSrc) && !/^\/media\//.test(logoSrc)) {
      return res.status(422).json({ error: 'Invalid partner', fields: { logoSrc: 'invalid' } })
    }
    const uploadId = uploadIdOf(logoSrc)
    if (uploadId) {
      const missing = await missingUploads([uploadId])
      if (missing.length) return res.status(422).json({ error: 'Invalid partner', fields: { logoSrc: 'missing' } })
      await markAttached([uploadId])
    }
    const doc = await SponsorshipPartner.create({
      name,
      logoSrc,
      type: PARTNER_TYPES.includes(req.body?.type) ? req.body.type : 'corporate',
      website: text(req.body?.website, 300),
      projects: (Array.isArray(req.body?.projects) ? req.body.projects : []).filter((id) => mongoose.isValidObjectId(id)).slice(0, 40),
      visible: Boolean(req.body?.visible),
      history: text(req.body?.history, 2000),
      sort: Number.isFinite(Number(req.body?.sort)) ? Math.round(Number(req.body.sort)) : 0,
    })
    await recordAudit(req.actor, 'sponsorship.partner.create', 'sponsorship', doc._id, doc.name)
    res.status(201).json({ item: toPartner(doc) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.patch('/partners/:id', requireManage, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await SponsorshipPartner.findById(req.params.id)
    if (!doc) return res.status(404).json({ error: 'Not found' })
    if (req.body?.name !== undefined) {
      const name = text(req.body.name, 140)
      if (name.length < 2) return res.status(422).json({ error: 'Invalid partner', fields: { name: 'required' } })
      doc.name = name
    }
    if (req.body?.logoSrc !== undefined) {
      const logoSrc = text(req.body.logoSrc, 240)
      if (logoSrc && !isStoryImageSrc(logoSrc) && !/^\/media\//.test(logoSrc)) {
        return res.status(422).json({ error: 'Invalid partner', fields: { logoSrc: 'invalid' } })
      }
      const uploadId = uploadIdOf(logoSrc)
      if (uploadId) {
        const missing = await missingUploads([uploadId])
        if (missing.length) return res.status(422).json({ error: 'Invalid partner', fields: { logoSrc: 'missing' } })
        await markAttached([uploadId])
      }
      doc.logoSrc = logoSrc
    }
    if (req.body?.type !== undefined && PARTNER_TYPES.includes(req.body.type)) doc.type = req.body.type
    if (req.body?.website !== undefined) doc.website = text(req.body.website, 300)
    if (req.body?.projects !== undefined) {
      doc.projects = (Array.isArray(req.body.projects) ? req.body.projects : []).filter((id) => mongoose.isValidObjectId(id)).slice(0, 40)
    }
    if (req.body?.visible !== undefined) doc.visible = Boolean(req.body.visible)
    if (req.body?.history !== undefined) doc.history = text(req.body.history, 2000)
    if (req.body?.sort !== undefined && Number.isFinite(Number(req.body.sort))) doc.sort = Math.round(Number(req.body.sort))
    await doc.save()
    await recordAudit(req.actor, 'sponsorship.partner.update', 'sponsorship', doc._id, doc.name)
    res.json({ item: toPartner(doc) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.delete('/partners/:id', requireManage, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await SponsorshipPartner.findByIdAndDelete(req.params.id)
    if (!doc) return res.status(404).json({ error: 'Not found' })
    await recordAudit(req.actor, 'sponsorship.partner.delete', 'sponsorship', doc._id, doc.name)
    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

/* ── Partnership requests CRM ── */

sponsorshipAdminRouter.get('/requests', async (req, res, next) => {
  try {
    const status = REQUEST_STATUSES.includes(req.query.status) ? req.query.status : ''
    const filter = status ? { status } : {}
    const docs = await PartnershipRequest.find(filter).sort({ createdAt: -1 }).limit(200).lean()
    const newCount = await PartnershipRequest.countDocuments({ status: 'new' })
    res.json({ items: docs.map(toRequest), newCount })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.get('/requests/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await PartnershipRequest.findById(req.params.id).lean()
    if (!doc) return res.status(404).json({ error: 'Not found' })
    res.json({ item: toRequest(doc) })
  } catch (error) {
    next(error)
  }
})

sponsorshipAdminRouter.patch('/requests/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' })
    const doc = await PartnershipRequest.findById(req.params.id)
    if (!doc) return res.status(404).json({ error: 'Not found' })
    const body = req.body || {}
    const author = req.actor?.name || ''

    if (body.status !== undefined) {
      if (!REQUEST_STATUSES.includes(body.status)) return res.status(422).json({ error: 'Invalid status' })
      if (body.status !== doc.status) {
        doc.contactHistory.push({ action: 'status', detail: `${doc.status} → ${body.status}`, author })
        doc.status = body.status
      }
    }
    if (body.assignee !== undefined) {
      doc.assignee = text(body.assignee, 80)
      doc.assigneeId = text(body.assigneeId, 40)
      doc.contactHistory.push({ action: 'assignee', detail: doc.assignee || 'unassigned', author })
    }
    if (body.followUpAt !== undefined) {
      doc.followUpAt = body.followUpAt ? new Date(body.followUpAt) : null
      if (doc.followUpAt && Number.isNaN(doc.followUpAt.getTime())) return res.status(422).json({ error: 'Invalid follow-up date' })
      doc.contactHistory.push({ action: 'follow_up', detail: doc.followUpAt ? doc.followUpAt.toISOString().slice(0, 10) : 'cleared', author })
    }
    if (typeof body.note === 'string' && text(body.note, 2000)) {
      doc.notes.push({ text: text(body.note, 2000), author })
      doc.contactHistory.push({ action: 'note', detail: text(body.note, 120), author })
    }
    if (body.collaborationType !== undefined && COLLABORATION_TYPES.includes(body.collaborationType)) {
      doc.collaborationType = body.collaborationType
    }
    await doc.save()
    await recordAudit(req.actor, 'sponsorship.request.update', 'sponsorship', doc._id, `${doc.company} ${doc.status}`)
    res.json({ item: toRequest(doc) })
  } catch (error) {
    next(error)
  }
})
