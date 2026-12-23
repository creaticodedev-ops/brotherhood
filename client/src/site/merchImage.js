const UPLOAD = /^\/api\/media\/([a-f0-9]{24})$/
const STATIC = /^\/media\/([a-z0-9-]+\.(?:jpg|jpeg|png|webp))$/i

export const MERCH_WIDTHS = {
  thumb: [160, 320],
  card: [480, 800],
  gallery: [480, 800, 1200],
}

export const isOptimizableMerchSrc = (src) => UPLOAD.test(src || '') || STATIC.test(src || '')

export const merchImageUrl = (src, width, format = 'webp') => {
  if (!src) return ''
  const upload = UPLOAD.exec(src)
  if (upload) return `/api/media/${upload[1]}?w=${width}&fm=${format}`
  const file = STATIC.exec(src)
  if (file) return `/api/media/static/${file[1]}?w=${width}&fm=${format}`
  return src
}

export const merchOriginalUrl = (src) => src || ''

export const merchSrcSet = (src, widths, format) => widths.map((width) => `${merchImageUrl(src, width, format)} ${width}w`).join(', ')
