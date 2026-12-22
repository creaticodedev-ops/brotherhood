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

export const presentAttribute = (attr) => {
  const kind = inferAttributeKind(attr)
  const name = String(attr?.name || '').trim()
  const looksGenericColor = /^(couleur|color|colour|لون)$/i.test(name)
  const looksGenericSize = /^(taille|size|مقاس|المقاس)$/i.test(name)
  let nextName = name
  if (kind === 'size' && (looksGenericColor || !name)) nextName = 'Taille'
  else if (kind === 'color' && (looksGenericSize || !name)) nextName = 'Couleur'
  return { ...attr, kind, name: nextName }
}

export const YMD = /^\d{4}-\d{2}-\d{2}$/

export const shopTodayYmd = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())

export const addDaysYmd = (ymd, days) => {
  const [y, m, d] = String(ymd).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export const isPlannedPaymentDate = (value, { maxDays = 180 } = {}) => {
  if (!YMD.test(String(value || ''))) return false
  const today = shopTodayYmd()
  return value >= today && value <= addDaysYmd(today, maxDays)
}
