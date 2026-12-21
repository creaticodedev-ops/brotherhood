import { useSyncExternalStore } from 'react'

const KEY = 'bh.merch.cart.v1'

const read = () => {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { items: [] }
    const data = JSON.parse(raw)
    if (!Array.isArray(data?.items)) return { items: [] }
    return { items: data.items.filter((item) => item?.productId && item?.variantId && item?.quantity > 0).slice(0, 30) }
  } catch {
    return { items: [] }
  }
}

const write = (cart) => {
  localStorage.setItem(KEY, JSON.stringify({ items: cart.items, updatedAt: Date.now() }))
  window.dispatchEvent(new CustomEvent('bh:merch-cart', { detail: cart }))
  return cart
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
  const cart = read()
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
  const cart = read()
  const item = cart.items.find((row) => row.productId === productId && row.variantId === variantId)
  if (!item) return cart
  const next = Math.round(Number(quantity) || 0)
  if (next <= 0) cart.items = cart.items.filter((row) => !(row.productId === productId && row.variantId === variantId))
  else item.quantity = Math.min(item.maxStock || 99, next)
  return write(cart)
}

export const removeFromCart = (productId, variantId) => {
  const cart = read()
  cart.items = cart.items.filter((row) => !(row.productId === productId && row.variantId === variantId))
  return write(cart)
}

export const clearCart = () => write({ items: [] })

export const useMerchCart = () => useSyncExternalStore(subscribe, read, () => ({ items: [] }))
