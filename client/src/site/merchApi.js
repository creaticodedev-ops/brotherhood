const qs = (params) => {
  const search = new URLSearchParams()
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  })
  const text = search.toString()
  return text ? `?${text}` : ''
}

export const loadMerchCatalog = async (params = {}, signal) => {
  const response = await fetch(`/api/merch${qs(params)}`, { signal })
  if (response.status === 404) return null
  if (!response.ok) throw Object.assign(new Error('merch'), { status: response.status })
  return response.json()
}

export const loadMerchProduct = async (slug, signal) => {
  const response = await fetch(`/api/merch/${encodeURIComponent(slug)}`, { signal })
  if (response.status === 404) return { product: null, related: [], settings: null }
  if (!response.ok) throw Object.assign(new Error('merch'), { status: response.status })
  return response.json()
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
    .join(' · ')
