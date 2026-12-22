const qs = (params) => {
  const search = new URLSearchParams()
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  })
  const text = search.toString()
  return text ? `?${text}` : ''
}

const catalogCache = { at: 0, key: '', data: null }
const productCache = new Map()
const CACHE_MS = 20_000

export const loadMerchCatalog = async (params = {}, signal) => {
  const key = qs(params)
  if (!signal && catalogCache.data && catalogCache.key === key && Date.now() - catalogCache.at < CACHE_MS) return catalogCache.data
  const response = await fetch(`/api/merch${key}`, { signal })
  if (response.status === 404) return null
  if (!response.ok) throw Object.assign(new Error('merch'), { status: response.status })
  const data = await response.json()
  if (!signal) {
    catalogCache.at = Date.now()
    catalogCache.key = key
    catalogCache.data = data
  }
  return data
}

export const loadMerchProduct = async (slug, signal) => {
  const cached = productCache.get(slug)
  if (!signal && cached && Date.now() - cached.at < CACHE_MS) return cached.data
  const response = await fetch(`/api/merch/${encodeURIComponent(slug)}`, { signal })
  if (response.status === 404) return { product: null, related: [], settings: null }
  if (!response.ok) throw Object.assign(new Error('merch'), { status: response.status })
  const data = await response.json()
  if (!signal) productCache.set(slug, { at: Date.now(), data })
  return data
}

export const invalidateMerchCache = () => {
  catalogCache.at = 0
  catalogCache.data = null
  productCache.clear()
}

export const submitMerchOrder = async (body) => {
  const response = await fetch('/api/merch/orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw Object.assign(new Error(data.error || 'order_failed'), {
      status: response.status,
      fields: data.fields || {},
    })
  }
  invalidateMerchCache()
  return data
}

export const formatMad = (amount, currency = 'MAD', locale = 'fr') => {
  const value = Number(amount)
  if (!Number.isFinite(value)) return ''
  try {
    return new Intl.NumberFormat(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-MA' : 'fr-MA', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value)
  } catch {
    return `${Math.round(value)} ${currency}`
  }
}

export const attributeLabel = (attributes = {}) =>
  Object.values(attributes)
    .filter(Boolean)
    .map((value) => {
      const text = String(value)
      return /^(xxs|xs|s|m|l|xl|xxl|2xl|3xl|4xl)$/i.test(text) ? text.toUpperCase() : text
    })
    .join(' · ')
