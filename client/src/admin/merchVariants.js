const rid = () => Math.random().toString(36).slice(2, 10)

export const slugify = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)

export const COLOR_PRESETS = [
  { label: 'Noir', hex: '#111111' },
  { label: 'Rouge', hex: '#FF2948' },
  { label: 'Blanc', hex: '#F4F5F3' },
  { label: 'Gris', hex: '#6B6B6B' },
  { label: 'Beige', hex: '#C4B7A6' },
  { label: 'Bleu', hex: '#1E3A5F' },
  { label: 'Vert', hex: '#1F4D3A' },
]

/** Cartesian product of attribute options → variant attribute maps. */
export const buildCombinations = (attributes = []) => {
  const usable = attributes.filter((attr) => attr?.id && (attr.options || []).length)
  if (!usable.length) return [{}]
  return usable.reduce(
    (rows, attr) =>
      rows.flatMap((row) =>
        attr.options.map((opt) => ({
          ...row,
          [attr.id]: opt.value || opt.id,
        })),
      ),
    [{}],
  )
}

export const combinationKey = (attributes = {}) =>
  Object.keys(attributes)
    .sort()
    .map((key) => `${key}:${attributes[key]}`)
    .join('|')

export const labelForCombination = (attributes = {}, defs = []) =>
  defs
    .map((attr) => {
      const value = attributes[attr.id]
      const opt = (attr.options || []).find((item) => (item.value || item.id) === value)
      return opt?.label || value
    })
    .filter(Boolean)
    .join(' · ')

/**
 * Rebuild the variant list from attributes while preserving price/stock/sku/images
 * for combinations that already exist.
 */
export const syncVariantsFromAttributes = (product) => {
  const attributes = product.attributes || []
  const previous = product.variants || []
  const byKey = new Map(previous.map((variant) => [combinationKey(variant.attributes || {}), variant]))
  const combinations = buildCombinations(attributes)
  const basePrice = Number(product.basePrice) || 0
  const slug = slugify(product.slug || product.title || 'item') || 'item'

  if (!attributes.length) {
    const existing = previous.find((variant) => !Object.keys(variant.attributes || {}).length) || previous[0]
    return [
      {
        id: existing?.id || 'default',
        sku: existing?.sku || `${slug}-default`,
        attributes: {},
        price: existing?.price ?? basePrice,
        compareAtPrice: existing?.compareAtPrice ?? product.compareAtPrice ?? null,
        stock: existing?.stock ?? 0,
        reserved: existing?.reserved ?? 0,
        available: existing?.available !== false,
        images: existing?.images || [],
      },
    ]
  }

  return combinations.map((combo, index) => {
    const key = combinationKey(combo)
    const existing = byKey.get(key)
    const suffix = Object.values(combo)
      .map((value) => slugify(value))
      .filter(Boolean)
      .join('-')
      .slice(0, 40)
    return {
      id: existing?.id || rid(),
      sku: existing?.sku || `${slug}-${suffix || index + 1}`.slice(0, 80),
      attributes: combo,
      price: existing?.price ?? basePrice,
      compareAtPrice: existing?.compareAtPrice ?? null,
      stock: existing?.stock ?? 0,
      reserved: existing?.reserved ?? 0,
      available: existing?.available !== false,
      images: existing?.images || [],
    }
  })
}

export const emptyAttribute = (kind = 'text') => ({
  id: rid(),
  name: kind === 'color' ? 'Couleur' : kind === 'size' ? 'Taille' : 'Attribut',
  kind,
  options: [],
})

export const emptyOption = (label = '', hex = '') => {
  const value = slugify(label) || rid()
  return { id: value, label: label || value, value, hex }
}
