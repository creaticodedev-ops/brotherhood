import 'dotenv/config'
import express from 'express'
import { connectDB, dbState, disconnectDB } from './configs/db.js'
import { migrateLegacyStatuses } from './models/Registration.js'
import { adminRouter } from './routes/admin.js'
import { marketRouter } from './routes/market.js'
import { mediaRouter } from './routes/media.js'
import { newsRouter } from './routes/news.js'
import { finalizeRouter } from './routes/finalize.js'
import { registrationsRouter } from './routes/registrations.js'
import { storiesRouter } from './routes/stories.js'
import { eventsRouter } from './routes/events.js'
import { sponsorshipRouter } from './routes/sponsorship.js'
import { merchRouter } from './routes/merch.js'
import { adminConfigured, loadAdminAccount } from './services/adminAuth.js'
import { seedStories } from './services/stories.js'
import { seedEvents } from './services/events.js'

const PORT = Number(process.env.PORT) || 5000
const HOST = process.env.HOST || (process.env.RENDER ? '0.0.0.0' : '127.0.0.1')

const app = express()
app.disable('x-powered-by')
// Render (and the Vercel rewrite in front of it) is one reverse proxy. Trusting that
// single hop makes req.ip the visitor, so login and registration limits are per person.
if (process.env.RENDER) app.set('trust proxy', 1)
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  })
  next()
})
app.use(express.json({ limit: '2mb' }))

app.get('/api/health', (_req, res) => {
  const db = dbState()
  res.status(db === 'connected' ? 200 : 503).json({ status: db === 'connected' ? 'ok' : 'degraded', db })
})

app.use('/api/market', marketRouter)
app.use('/api/news', newsRouter)
app.use('/api/registrations', registrationsRouter)
app.use('/api/finalize', finalizeRouter)
app.use('/api/stories', storiesRouter)
app.use('/api/events', eventsRouter)
app.use('/api/sponsorship', sponsorshipRouter)
app.use('/api/merch', merchRouter)
app.use('/api/media', mediaRouter)
app.use('/api/admin', adminRouter)

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }))

app.use((err, _req, res, _next) => {
  const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500)
  if (status >= 500) console.error('[api]', String(err.message || 'error').replace(/mongodb(?:\+srv)?:\/\/\S+/gi, 'mongodb://[redacted]'))
  const message = typeof err.expose === 'string' ? err.expose : status < 500 ? 'Bad request' : 'Internal server error'
  res.status(status).json({ error: message })
})

if (await connectDB()) {
  await migrateLegacyStatuses().catch((error) => console.error('[db] Status migration failed:', error.message))
  await seedStories().catch((error) => console.error('[stories] Seed failed:', error.message))
  await seedEvents().catch((error) => console.error('[events] Seed failed:', error.message))
  await loadAdminAccount().catch((error) => console.error('[admin] Account loading failed:', error.message))
  if (!adminConfigured()) console.warn('[admin] No administrator account yet - set ADMIN_PASSWORD (12 characters minimum) in server/.env and restart')
}

const server = app.listen(PORT, HOST, () => {
  console.log(`[api] Brotherhood API listening on http://${HOST}:${PORT}`)
})
server.on('error', (error) => {
  console.error(`[api] Cannot listen on ${HOST}:${PORT} — ${error.message}`)
  process.exit(1)
})

const shutdown = async () => {
  server.close()
  await disconnectDB()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
