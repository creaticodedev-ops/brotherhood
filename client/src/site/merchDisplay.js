const SIZE_TOKENS = /^(xxs|xs|s|m|l|xl|xxl|2xl|3xl|4xl|5xl|\d{2,3})$/i
const COLOR_WORDS =
  /^(noir|black|rouge|red|blanc|white|gris|grey|gray|beige|bleu|blue|vert|green|marron|brown|navy|bordeaux|kaki|olive|orange|rose|pink|jaune|yellow|ivoire|ivory)$/i

const CLIPBOARD_JUNK = [
  /\s*copier le r[eé]sum[eé]\s*/gi,
  /\s*copy (the )?summary\s*/gi,
  /\s*copy to clipboard\s*/gi,
  /\s*نسخ الملخص\s*/g,
]

export const sanitizePublicCopy = (value) => {
  let text = String(value || '')
  for (const pattern of CLIPBOARD_JUNK) text = text.replace(pattern, ' ')
  return text.replace(/\s{2,}/g, ' ').trim()
}

export const inferAttributeKind = (attr) => {
  const options = attr?.options || []
  if (!options.length) return attr?.kind || 'text'
  const sizeHits = options.filter((opt) => SIZE_TOKENS.test(String(opt.label || opt.value || opt.id || '').trim())).length
  const colorHits = options.filter((opt) => {
    const hex = String(opt.hex || '').trim()
    return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex) || COLOR_WORDS.test(String(opt.label || opt.value || '').trim())
  }).length
  if (sizeHits >= Math.ceil(options.length * 0.7)) return 'size'
  if (colorHits >= Math.ceil(options.length * 0.6) || options.some((opt) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(opt.hex || '')))) {
    return 'color'
  }
  return attr?.kind || 'text'
}

export const presentAttribute = (attr, copy = {}) => {
  const kind = inferAttributeKind(attr)
  const name = String(attr?.name || '').trim()
  const looksGenericColor = /^(couleur|color|colour|لون)$/i.test(name)
  const looksGenericSize = /^(taille|size|مقاس|المقاس)$/i.test(name)
  let label = name
  if (kind === 'size' && (looksGenericColor || !name)) label = copy.sizeLabel || copy.sizeGuide || 'Taille'
  else if (kind === 'color' && (looksGenericSize || !name)) label = copy.colorLabel || 'Couleur'
  else if (kind === 'size' && looksGenericSize) label = copy.sizeLabel || name
  else if (kind === 'color' && looksGenericColor) label = copy.colorLabel || name
  return { ...attr, kind, name: label }
}

export const displayTitle = (title) => {
  const raw = String(title || '').trim()
  const stripped = raw.replace(/^(the\s+)?brotherhood\s*[—–-]\s*/i, '').trim()
  return stripped || raw
}

export const formatShopPrice = (amount, locale = 'fr') => {
  const n = Math.round(Number(amount) || 0)
  const grouped = new Intl.NumberFormat(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-MA' : 'fr-MA', {
    maximumFractionDigits: 0,
  }).format(n)
  if (locale === 'ar') return `${grouped} د.م.`
  return `${grouped} DH`
}

export const variantCaption = (attributes = {}) =>
  Object.values(attributes || {})
    .filter(Boolean)
    .map((value) => {
      const text = String(value)
      return SIZE_TOKENS.test(text) ? text.toUpperCase() : text
    })
    .join(' · ')

export const shopTodayYmd = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

export const addDaysYmd = (ymd, days) => {
  const [y, m, d] = String(ymd).split('-').map(Number)
  const next = new Date(Date.UTC(y, m - 1, d + days))
  return next.toISOString().slice(0, 10)
}

export const isMoroccanPhone = (value) => {
  const compact = String(value || '').replace(/[\s().\-\u00a0\u202f]/g, '')
  const input = compact.startsWith('00') ? `+${compact.slice(2)}` : compact
  return /^(?:\+212|0)[5-7]\d{8}$/.test(input)
}

export const toMoroccanE164 = (value) => {
  const compact = String(value || '').replace(/[\s().\-\u00a0\u202f]/g, '')
  let input = compact.startsWith('00') ? `+${compact.slice(2)}` : compact
  if (input.startsWith('0')) input = `+212${input.slice(1)}`
  if (/^[5-7]\d{8}$/.test(input)) input = `+212${input}`
  return isMoroccanPhone(input) ? input : ''
}

export const todayYmd = () => shopTodayYmd()

export const isPlannedDate = (value, { maxDays = 180 } = {}) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false
  const today = shopTodayYmd()
  return value >= today && value <= addDaysYmd(today, maxDays)
}

const CATEGORY_LABELS = {
  fr: {
    'Sweatshirts & Hoodies': 'Sweats et hoodies',
    'Sweatshirts and Hoodies': 'Sweats et hoodies',
    Hoodies: 'Hoodies',
    'T-shirts': 'T-shirts',
    Tshirts: 'T-shirts',
    Accessories: 'Accessoires',
    Accessoires: 'Accessoires',
  },
  en: {
    'Sweats et hoodies': 'Sweatshirts & hoodies',
    'Sweatshirts & Hoodies': 'Sweatshirts & hoodies',
    'T-shirts': 'T-shirts',
    Accessoires: 'Accessories',
    Accessories: 'Accessories',
  },
  ar: {
    'Sweatshirts & Hoodies': 'سويت شيرت وهوديز',
    'Sweats et hoodies': 'سويت شيرت وهوديز',
    'T-shirts': 'تيشيرتات',
    Accessoires: 'إكسسوارات',
    Accessories: 'إكسسوارات',
  },
}

export const categoryLabel = (value, locale = 'fr') => {
  const raw = String(value || '').trim()
  if (!raw) return ''
  return CATEGORY_LABELS[locale]?.[raw] || CATEGORY_LABELS.fr[raw] || raw
}

export const presentProduct = (product, copy = {}) => {
  if (!product) return product
  const sections = product.sections || {}
  return {
    ...product,
    displayTitle: displayTitle(product.title),
    summary: sanitizePublicCopy(product.summary),
    description: sanitizePublicCopy(product.description),
    attributes: (product.attributes || []).map((attr) => presentAttribute(attr, copy)),
    sections: {
      specs: sanitizePublicCopy(sections.specs),
      sizeGuide: sanitizePublicCopy(sections.sizeGuide),
      care: sanitizePublicCopy(sections.care),
      delivery: sanitizePublicCopy(sections.delivery),
      solidarity: sanitizePublicCopy(sections.solidarity),
    },
  }
}
