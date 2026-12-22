import { useCallback, useEffect, useMemo, useState } from 'react'
import { loadMerchCatalog } from './merchApi'
import { cartCount, useMerchCart } from './merchCart'
import { displayTitle, formatShopPrice } from './merchDisplay'
import { MerchCartDrawer } from './MerchCartDrawer'
import { ProductPage } from './ProductPage'
import { A, useCopy, usePageMeta } from './ui'
import './merchandising.css'

const Catalog = ({ onOpenCart, onSettings }) => {
  const { pack, locale } = useCopy()
  const copy = pack.merch
  const [filters, setFilters] = useState({ q: '', category: '', collection: '', availability: '', kind: '' })
  const [state, setState] = useState({ loading: true, error: null, data: null })

  usePageMeta(copy.metaTitle, copy.metaDescription, '/merchandising')

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setState((prev) => ({ ...prev, loading: true }))
      loadMerchCatalog(filters, controller.signal)
        .then((data) => {
          if (data == null) setState({ loading: false, error: { closed: true }, data: null })
          else {
            setState({ loading: false, error: null, data })
            onSettings?.(data.settings)
          }
        })
        .catch((error) => {
          if (error.name === 'AbortError') return
          setState({ loading: false, error, data: null })
        })
    }, filters.q ? 180 : 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [filters, onSettings])

  const featured = state.data?.featured || []
  const items = state.data?.items || []
  const collections = state.data?.collections || []
  const categories = state.data?.categories || []
  const kinds = state.data?.kinds || []

  const kindLabel = (kind) => copy.kinds?.[kind] || kind

  if (state.error?.closed) {
    return (
      <div className="container bh-merch-top bh-merch-empty">
        <h1>{copy.closedTitle}</h1>
        <p>{copy.closedBody}</p>
      </div>
    )
  }

  return (
    <div className="container bh-merch-top bh-merch-cat">
      <header className="bh-merch-cat-head">
        <p className="bh-merch-collection">{copy.kicker}</p>
        <h1>{copy.title}</h1>
        <p>{copy.lead}</p>
      </header>

      <div className="bh-merch-filters">
        <input
          type="search"
          value={filters.q}
          onChange={(event) => setFilters((prev) => ({ ...prev, q: event.target.value }))}
          placeholder={copy.search}
          aria-label={copy.search}
        />
        <select value={filters.category} onChange={(event) => setFilters((prev) => ({ ...prev, category: event.target.value }))} aria-label={copy.category}>
          <option value="">{copy.allCategories}</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select value={filters.collection} onChange={(event) => setFilters((prev) => ({ ...prev, collection: event.target.value }))} aria-label={copy.collection}>
          <option value="">{copy.allCollections}</option>
          {collections.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.title}
            </option>
          ))}
        </select>
        <select value={filters.kind} onChange={(event) => setFilters((prev) => ({ ...prev, kind: event.target.value }))} aria-label={copy.kind}>
          <option value="">{copy.allKinds}</option>
          {kinds.map((item) => (
            <option key={item} value={item}>
              {kindLabel(item)}
            </option>
          ))}
        </select>
        <select value={filters.availability} onChange={(event) => setFilters((prev) => ({ ...prev, availability: event.target.value }))} aria-label={copy.availability}>
          <option value="">{copy.anyAvailability}</option>
          <option value="in_stock">{copy.inStockOnly}</option>
          <option value="out">{copy.outOnly}</option>
        </select>
      </div>

      {state.loading && !state.data ? (
        <div className="bh-merch-skel" aria-busy="true">
          <i />
          <i />
          <i />
        </div>
      ) : null}

      {!state.loading && !items.length ? <p className="bh-merch-empty">{copy.empty}</p> : null}

      {featured.length && !filters.q && !filters.category && !filters.collection && !filters.kind && !filters.availability ? (
        <section className="bh-merch-featured" aria-labelledby="bh-merch-featured-title">
          <h2 id="bh-merch-featured-title">{copy.featured}</h2>
          <div className="bh-merch-grid">
            {featured.map((item) => (
              <ProductCard key={`f-${item.id}`} item={item} locale={locale} />
            ))}
          </div>
        </section>
      ) : null}

      {items.length ? (
        <section aria-labelledby="bh-merch-all-title">
          <h2 id="bh-merch-all-title" className="bh-merch-label" style={{ marginBottom: '1rem' }}>
            {copy.catalogue}
          </h2>
          <div className="bh-merch-grid">
            {items.map((item) => (
              <ProductCard key={item.id} item={item} locale={locale} />
            ))}
          </div>
        </section>
      ) : null}

      <div style={{ marginTop: '2rem' }}>
        <button type="button" className="bh-merch-share" onClick={onOpenCart}>
          {copy.openCart}
        </button>
      </div>
    </div>
  )
}

const ProductCard = ({ item, locale }) => (
  <A className="bh-merch-card" href={`/merchandising/${item.slug}`}>
    <div className="bh-merch-card-media">{item.cover ? <img src={item.cover} alt="" loading="lazy" /> : null}</div>
    <div className="bh-merch-card-body">
      {item.collectionTitle ? <small style={{ color: 'var(--merch-muted)' }}>{item.collectionTitle}</small> : null}
      <strong>{displayTitle(item.title)}</strong>
      <span dir="ltr">{formatShopPrice(item.price, locale)}</span>
    </div>
  </A>
)

export const Merchandising = ({ slug = null }) => {
  const { pack } = useCopy()
  const copy = pack.merch
  const cart = useMerchCart()
  const [cartOpen, setCartOpen] = useState(false)
  const [settings, setSettings] = useState(null)
  const count = useMemo(() => cartCount(cart), [cart])
  const onSettings = useCallback((value) => setSettings(value), [])
  const openCart = useCallback(() => setCartOpen(true), [])
  const closeCart = useCallback(() => setCartOpen(false), [])

  return (
    <div className="bh-merch">
      {slug ? <ProductPage slug={slug} onOpenCart={openCart} onSettings={onSettings} /> : <Catalog onOpenCart={openCart} onSettings={onSettings} />}
      {count && !cartOpen ? (
        <button type="button" className="bh-merch-cart-btn" onClick={openCart}>
          <span>{copy.cart}</span>
          <strong key={count}>{count}</strong>
        </button>
      ) : null}
      <MerchCartDrawer open={cartOpen} onClose={closeCart} settings={settings} />
    </div>
  )
}

export default Merchandising
