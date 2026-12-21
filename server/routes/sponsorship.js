import { Router } from 'express'
import { Notification, toNotification } from '../models/Notification.js'
import { COLLABORATION_TYPES, PartnershipRequest, toRequest } from '../models/PartnershipRequest.js'
import { SponsorshipDossier, toPublicDossier } from '../models/SponsorshipDossier.js'
import { SponsorshipEvent, todayKey } from '../models/SponsorshipEvent.js'
import { SponsorshipPartner, toPartner } from '../models/SponsorshipPartner.js'
import { SponsorshipProject, toProject } from '../models/SponsorshipProject.js'
import { loadSponsorshipSettings } from '../models/SponsorshipSettings.js'
import { publish } from '../services/adminEvents.js'
import { buildImpact } from '../services/sponsorshipImpact.js'
import { readDossierPdf } from '../services/sponsorshipFiles.js'

export const sponsorshipRouter = Router()

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const text = (value, max) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '')

const rateBuckets = new Map()
const hitLimit = (key, max, windowMs) => {
  const now = Date.now()
  const bucket = rateBuckets.get(key) || { count: 0, reset: now + windowMs }
  if (now > bucket.reset) {
    bucket.count = 0
    bucket.reset = now + windowMs
  }
  bucket.count += 1
  rateBuckets.set(key, bucket)
  return bucket.count > max
}

const publicSiteUrl = () => String(process.env.PUBLIC_SITE_URL || process.env.ADMIN_APP_URL || 'https://www.brotherhood07.com').replace(/\/+$/, '')

sponsorshipRouter.get('/', async (_req, res, next) => {
  try {
    const settings = await loadSponsorshipSettings()
    if (settings.pageEnabled === false) return res.status(404).json({ error: 'Not found' })

    const [impact, dossiers, projects, partners] = await Promise.all([
      buildImpact(),
      SponsorshipDossier.find({ status: 'published' }).sort({ sort: 1, year: -1, publishedAt: -1 }).lean(),
      SponsorshipProject.find({ published: true }).sort({ sort: 1, createdAt: -1 }).lean(),
      SponsorshipPartner.find({ visible: true }).sort({ sort: 1, name: 1 }).lean(),
    ])

    let featured = null
    if (settings.featuredDossier) {
      featured = dossiers.find((doc) => String(doc._id) === String(settings.featuredDossier)) || null
    }
    if (!featured) featured = dossiers.find((doc) => doc.featured) || dossiers[0] || null

    res.json({
      settings: {
        contactEmail: settings.contactEmail || '',
        heroImage: settings.heroImage || '/media/warmth-group.jpg',
        pageEnabled: true,
      },
      impact: impact.metrics,
      featured: featured ? toPublicDossier(featured) : null,
      dossiers: dossiers.map(toPublicDossier),
      projects: projects.map(toProject),
      partners: partners.map(toPartner),
      shareBase: `${publicSiteUrl()}/sponsorship`,
    })
  } catch (error) {
    next(error)
  }
})

sponsorshipRouter.get('/dossiers/:slug', async (req, res, next) => {
  try {
    const slug = text(req.params.slug, 80).toLowerCase()
    if (!SLUG.test(slug)) return res.status(404).json({ error: 'Not found' })
    const doc = await SponsorshipDossier.findOne({ slug, status: 'published' }).lean()
    if (!doc) return res.status(404).json({ error: 'Not found' })
    res.json({
      dossier: toPublicDossier(doc),
      shareUrl: `${publicSiteUrl()}/sponsorship/dossiers/${doc.slug}`,
    })
  } catch (error) {
    next(error)
  }
})

sponsorshipRouter.get('/dossiers/:slug/pdf', async (req, res, next) => {
  try {
    const slug = text(req.params.slug, 80).toLowerCase()
    if (!SLUG.test(slug)) return res.status(404).json({ error: 'Not found' })
    const dossier = await SponsorshipDossier.findOne({ slug, status: 'published' }).select('_id title currentFile').lean()
    if (!dossier?.currentFile) return res.status(404).json({ error: 'Not found' })
    const file = await readDossierPdf(dossier._id)
    if (!file) return res.status(404).json({ error: 'Not found' })
    res.set({
      'Content-Type': file.contentType,
      'Content-Length': String(file.bytes),
      'Content-Disposition': `inline; filename="${file.originalName.replace(/"/g, '')}"`,
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    })
    res.send(file.data)
  } catch (error) {
    next(error)
  }
})

sponsorshipRouter.post('/dossiers/:slug/events', async (req, res, next) => {
  try {
    const ip = req.ip || 'unknown'
    if (hitLimit(`evt:${ip}`, 60, 60_000)) return res.status(429).json({ error: 'Too many requests' })
    const slug = text(req.params.slug, 80).toLowerCase()
    const type = text(req.body?.type, 40)
    if (!SLUG.test(slug) || !['view', 'download_click', 'download'].includes(type)) {
      return res.status(422).json({ error: 'Invalid event' })
    }
    const dossier = await SponsorshipDossier.findOne({ slug, status: 'published' })
    if (!dossier) return res.status(404).json({ error: 'Not found' })

    const field = type === 'view' ? 'views' : type === 'download_click' ? 'downloadClicks' : 'downloads'
    dossier[field] = (dossier[field] || 0) + 1
    await dossier.save()
    await SponsorshipEvent.create({ type, dossier: dossier._id, day: todayKey() })
    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

sponsorshipRouter.post('/requests', async (req, res, next) => {
  try {
    const ip = req.ip || 'unknown'
    if (hitLimit(`req:${ip}`, 5, 15 * 60_000)) return res.status(429).json({ error: 'Too many requests' })

    // Honeypot: bots fill hidden fields; humans leave them empty.
    if (text(req.body?.website, 200) || text(req.body?.company_url, 200)) {
      return res.status(204).end()
    }

    const company = text(req.body?.company, 160)
    const contactName = text(req.body?.contactName, 120)
    const email = text(req.body?.email, 254).toLowerCase()
    const phone = text(req.body?.phone, 40)
    const collaborationType = COLLABORATION_TYPES.includes(req.body?.collaborationType) ? req.body.collaborationType : 'sponsorship'
    const projectInterest = text(req.body?.projectInterest, 160)
    const message = text(req.body?.message, 4000)
    const fields = {}
    if (company.length < 2) fields.company = 'required'
    if (contactName.length < 2) fields.contactName = 'required'
    if (!EMAIL.test(email)) fields.email = 'invalid'
    if (message.length < 10) fields.message = 'required'
    if (Object.keys(fields).length) return res.status(422).json({ error: 'Invalid request', fields })

    const doc = await PartnershipRequest.create({
      company,
      contactName,
      email,
      phone,
      collaborationType,
      projectInterest,
      message,
      status: 'new',
      contactHistory: [{ action: 'submitted', detail: 'Public partnership form', author: 'public' }],
    })

    await SponsorshipEvent.create({ type: 'request', day: todayKey() })

    const notification = await Notification.create({
      kind: 'partnership',
      partnershipRequest: doc._id,
      name: `${company} — ${contactName}`,
      detail: collaborationType,
      amount: 0,
      currency: 'MAD',
      duration: 'partnership',
      offer: 'partnership',
    })
    publish('partnership', { notification: toNotification(notification), request: toRequest(doc) })
    publish('notifications', { unread: await Notification.countDocuments({ readAt: null }), item: toNotification(notification) })

    res.status(201).json({ ok: true, id: String(doc._id) })
  } catch (error) {
    next(error)
  }
})
