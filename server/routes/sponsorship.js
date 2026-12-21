import { Router } from 'express'
import { SponsorshipDossier, toPublicDossier } from '../models/SponsorshipDossier.js'
import { SponsorshipEvent, todayKey } from '../models/SponsorshipEvent.js'
import { loadSponsorshipSettings } from '../models/SponsorshipSettings.js'
import { readDossierPdf } from '../services/sponsorshipFiles.js'

export const sponsorshipRouter = Router()

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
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

const pickFeatured = (dossiers, settings) => {
  if (settings?.featuredDossier) {
    const featured = dossiers.find((doc) => String(doc._id) === String(settings.featuredDossier))
    if (featured) return featured
  }
  return dossiers.find((doc) => doc.featured) || dossiers[0] || null
}

const sendPublishedPdf = async (slug, res) => {
  const dossier = await SponsorshipDossier.findOne({ slug, status: 'published' }).select('_id currentFile').lean()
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
}

const trackEvent = async (slug, type, res) => {
  const dossier = await SponsorshipDossier.findOne({ slug, status: 'published' })
  if (!dossier) return res.status(404).json({ error: 'Not found' })
  const field = type === 'view' ? 'views' : type === 'download_click' ? 'downloadClicks' : 'downloads'
  dossier[field] = (dossier[field] || 0) + 1
  await dossier.save()
  await SponsorshipEvent.create({ type, dossier: dossier._id, day: todayKey() })
  res.status(204).end()
}

sponsorshipRouter.get('/', async (_req, res, next) => {
  try {
    const settings = await loadSponsorshipSettings()
    if (settings.pageEnabled === false) return res.status(404).json({ error: 'Not found' })
    const dossiers = await SponsorshipDossier.find({ status: 'published' }).sort({ sort: 1, year: -1, publishedAt: -1 }).lean()
    const featured = pickFeatured(dossiers, settings)
    res.json({
      featured: featured ? toPublicDossier(featured) : null,
      dossiers: dossiers.map(toPublicDossier),
      shareBase: `${publicSiteUrl()}/sponsorship`,
    })
  } catch (error) {
    next(error)
  }
})

/* Legacy dossier paths — registered before /:slug */
sponsorshipRouter.get('/dossiers/:slug/pdf', async (req, res, next) => {
  try {
    const slug = text(req.params.slug, 80).toLowerCase()
    if (!SLUG.test(slug)) return res.status(404).json({ error: 'Not found' })
    await sendPublishedPdf(slug, res)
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
      shareUrl: `${publicSiteUrl()}/sponsorship/${doc.slug}`,
    })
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
    await trackEvent(slug, type, res)
  } catch (error) {
    next(error)
  }
})

sponsorshipRouter.get('/:slug/pdf', async (req, res, next) => {
  try {
    const slug = text(req.params.slug, 80).toLowerCase()
    if (!SLUG.test(slug)) return res.status(404).json({ error: 'Not found' })
    await sendPublishedPdf(slug, res)
  } catch (error) {
    next(error)
  }
})

sponsorshipRouter.post('/:slug/events', async (req, res, next) => {
  try {
    const ip = req.ip || 'unknown'
    if (hitLimit(`evt:${ip}`, 60, 60_000)) return res.status(429).json({ error: 'Too many requests' })
    const slug = text(req.params.slug, 80).toLowerCase()
    const type = text(req.body?.type, 40)
    if (!SLUG.test(slug) || !['view', 'download_click', 'download'].includes(type)) {
      return res.status(422).json({ error: 'Invalid event' })
    }
    await trackEvent(slug, type, res)
  } catch (error) {
    next(error)
  }
})

sponsorshipRouter.get('/:slug', async (req, res, next) => {
  try {
    const slug = text(req.params.slug, 80).toLowerCase()
    if (!SLUG.test(slug)) return res.status(404).json({ error: 'Not found' })
    const doc = await SponsorshipDossier.findOne({ slug, status: 'published' }).lean()
    if (!doc) return res.status(404).json({ error: 'Not found' })
    const dossiers = await SponsorshipDossier.find({ status: 'published' })
      .sort({ sort: 1, year: -1, publishedAt: -1 })
      .select('slug title edition year')
      .lean()
    res.json({
      dossier: toPublicDossier(doc),
      dossiers: dossiers.map((item) => ({
        slug: item.slug,
        title: item.title,
        edition: item.edition || '',
        year: item.year || '',
      })),
      shareUrl: `${publicSiteUrl()}/sponsorship/${doc.slug}`,
    })
  } catch (error) {
    next(error)
  }
})
