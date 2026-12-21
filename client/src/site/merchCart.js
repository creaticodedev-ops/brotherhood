import { useSyncExternalStore } from 'react'

const KEY = 'bh.merch.cart.v1'
const EMPTY = Object.freeze({ items: Object.freeze([]) })

let snapshot = EMPTY
let snapshotKey = ''

const normalize = (raw) => {
  try {
    if (!raw) return EMPTY
    const data = JSON.parse(raw)
    if (!Array.isArray(data?.items)) return EMPTY
    const items = data.items
      .filter((item) => item?.productId && item?.variantId && item?.quantity > 0)
      .slice(0, 30)
      .map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        slug: item.slug || '',
        title: item.title || '',
        sku: item.sku || '',
        attributes: item.attributes && typeof item.attributes === 'object' ? item.attributes : {},
        image: item.image || '',
        unitPrice: Number(item.unitPrice) || 0,
        quantity: Math.max(1, Number(item.quantity) || 1),
        maxStock: Math.max(1, Number(item.maxStock) || 99),
        currency: item.currency || 'MAD',
      }))
    if (!items.length) return EMPTY
    return { items }
  } catch {
    return EMPTY
  }
}

/** Stable getSnapshot: same reference when cart contents are unchanged (required by useSyncExternalStore). */
const read = () => {
  let raw = ''
  try {
    raw = localStorage.getItem(KEY) || ''
  } catch {
    raw = ''
  }
  if (raw === snapshotKey) return snapshot
  snapshotKey = raw
  snapshot = normalize(raw)
  return snapshot
}

const write = (cart) => {
  const items = Array.isArray(cart?.items) ? cart.items : []
  const next = items.length ? { items } : EMPTY
  const raw = items.length ? JSON.stringify({ items, updatedAt: Date.now() }) : ''
  try {
    if (raw) localStorage.setItem(KEY, raw)
    else localStorage.removeItem(KEY)
  } catch {
    /* private mode / quota — keep in-memory snapshot */
  }
  snapshotKey = raw
  snapshot = next
  window.dispatchEvent(new CustomEvent('bh:merch-cart', { detail: next }))
  return next
}

const subscribe = (onStore) => {
  const handler = () => onStore()
  window.addEventListener('bh:merch-cart', handler)
  window.addEventListener('storage', handler)
  return () => {
    window.removeEventListener('bh:merch-cart', handler)
    window.removeEventListener('storage', handler)
  }
}

export const getCart = () => read()

export const cartCount = (cart = read()) => cart.items.reduce((sum, item) => sum + (item.quantity || 0), 0)

export const cartSubtotal = (cart = read()) =>
  Math.round(cart.items.reduce((sum, item) => sum + (Number(item.unitPrice) || 0) * (item.quantity || 0), 0) * 100) / 100

export const addToCart = (line) => {
  const cart = { items: [...read().items] }
  const existing = cart.items.find((item) => item.productId === line.productId && item.variantId === line.variantId)
  if (existing) {
    const max = Math.max(1, Number(line.maxStock) || Number(existing.maxStock) || 99)
    existing.quantity = Math.min(max, existing.quantity + (line.quantity || 1))
    existing.unitPrice = line.unitPrice
    existing.maxStock = max
    existing.image = line.image || existing.image
    existing.title = line.title || existing.title
    existing.attributes = line.attributes || existing.attributes
  } else {
    cart.items.push({
      productId: line.productId,
      variantId: line.variantId,
      slug: line.slug,
      title: line.title,
      sku: line.sku || '',
      attributes: line.attributes || {},
      image: line.image || '',
      unitPrice: Number(line.unitPrice) || 0,
      quantity: Math.max(1, Math.min(Number(line.maxStock) || 99, line.quantity || 1)),
      maxStock: Number(line.maxStock) || 99,
      currency: line.currency || 'MAD',
    })
  }
  return write(cart)
}

export const setCartQuantity = (productId, variantId, quantity) => {
  const cart = { items: [...read().items] }
  const item = cart.items.find((row) => row.productId === productId && row.variantId === variantId)
  if (!item) return read()
  const next = Math.round(Number(quantity) || 0)
  if (next <= 0) cart.items = cart.items.filter((row) => !(row.productId === productId && row.variantId === variantId))
  else item.quantity = Math.min(item.maxStock || 99, next)
  return write(cart)
}

export const removeFromCart = (productId, variantId) => {
  const cart = { items: read().items.filter((row) => !(row.productId === productId && row.variantId === variantId)) }
  return write(cart)
}

export const clearCart = () => write(EMPTY)

export const useMerchCart = () => useSyncExternalStore(subscribe, read, () => EMPTY)
