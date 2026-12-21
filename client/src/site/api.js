import { CATEGORIES, creativeFrames, queryStories, relatedStories, STORIES } from '../../../shared/catalog.js'

const qs = (params) => {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  })
  const text = search.toString()
  return text ? `?${text}` : ''
}

export const loadStories = async (params = {}) => {
  try {
    const response = await fetch(`/api/stories${qs(params)}`)
    if (!response.ok) throw new Error(String(response.status))
    const data = await response.json()
    return { ...data, source: 'api' }
  } catch {
    const local = queryStories(STORIES, params)
    return { ...local, categories: CATEGORIES, source: 'local' }
  }
}

export const loadStory = async (slug) => {
  try {
    const response = await fetch(`/api/stories/${encodeURIComponent(slug)}`)
    if (response.status === 404) return { item: null, related: [], source: 'api' }
    if (!response.ok) throw new Error(String(response.status))
    const data = await response.json()
    return { ...data, source: 'api' }
  } catch {
    const item = STORIES.find((story) => story.slug === slug && story.published !== false) || null
    return { item, related: item ? relatedStories(STORIES, item) : [], source: 'local' }
  }
}

export const loadCreative = async () => {
  const data = await loadStories({ limit: 60 })
  return { frames: creativeFrames(data.items), source: data.source }
}

const SUBMIT_TIMEOUT_MS = 90_000

/** A dropped or stalled connection ends as status 0 instead of an endless spinner. The draft stays saved. */
export const submitApplication = async (body) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS)
  let response
  try {
    response = await fetch('/api/registrations', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
  } catch {
    const error = new Error('Network error')
    error.status = 0
    error.fields = {}
    throw error
  } finally {
    clearTimeout(timer)
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data.error || 'Request failed')
    error.status = response.status
    error.fields = data.fields || {}
    throw error
  }
  return data
}

export const loadSponsorship = async () => {
  const response = await fetch('/api/sponsorship')
  if (!response.ok) throw Object.assign(new Error('sponsorship'), { status: response.status })
  return response.json()
}

export const trackDossierEvent = async (slug, type) => {
  try {
    await fetch(`/api/sponsorship/dossiers/${encodeURIComponent(slug)}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type }),
    })
  } catch {
    /* analytics must never block the reader */
  }
}

export const submitPartnershipRequest = async (body) => {
  const response = await fetch('/api/sponsorship/requests', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data.error || 'Request failed')
    error.status = response.status
    error.fields = data.fields || {}
    throw error
  }
  return data
}

export { CATEGORIES }
