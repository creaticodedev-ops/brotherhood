import { useCallback, useEffect, useMemo, useState } from 'react'
import { loadMerchCatalog } from './merchApi'
import { cartCount, useMerchCart } from './merchCart'
import { categoryLabel, displayTitle, formatShopPrice } from './merchDisplay'
import { MERCH_WIDTHS } from './merchImage.js'
import { MerchImage } from './MerchPicture.jsx'
import { MerchCartDrawer } from './MerchCartDrawer'
import { MerchSelect } from './MerchSelect'
import { ProductPage } from './ProductPage'
import { A, useCopy, usePageMeta } from './ui'
import './merchandising.css'

const emptyFilters = { q: '', category: '', collection: '', availability: '', kind: '' }

const Catalog = ({ onSettings }) => {
  const { pack, locale } = useCopy()
  const copy = pack.merch
  const [filters, setFilters] = useState(emptyFilters)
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
  const filtered = Boolean(filters.q || filters.category || filters.collection || filters.kind || filters.availability)
  const featuredIds = useMemo(() => new Set(featured.map((item) => item.id)), [featured])
  const showFeatured = !filtered && featured.length > 0
  const catalogue = showFeatured ? items.filter((item) => !featuredIds.has(item.id)) : items
  const kindLabel = (kind) => copy.kinds?.[kind] || kind
  const filterKey = `${filters.q}|${filters.category}|${filters.collection}|${filters.kind}|${filters.availability}|${catalogue.map((item) => item.id).join(',')}`

  if (state.error?.closed) {
    return (
      <div className="container bh-merch-top bh-merch-empty-state">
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

      <div className="bh-merch-toolbar" role="search">
        <label className="bh-merch-search">
          <input
            type="search"
            value={filters.q}
            onChange={(event) => setFilters((prev) => ({ ...prev, q: event.target.value }))}
            placeholder={copy.search}
            aria-label={copy.search}
          />
        </label>
        <MerchSelect
          value={filters.category}
          ariaLabel={copy.category}
          placeholder={copy.allCategories}
          options={categories.map((item) => ({ value: item, label: categoryLabel(item, locale) }))}
          onChange={(category) => setFilters((prev) => ({ ...prev, category }))}
        />
        {collections.length ? (
          <MerchSelect
            value={filters.collection}
            ariaLabel={copy.collection}
            placeholder={copy.allCollections}
            options={collections.map((item) => ({ value: item.slug, label: item.title }))}
            onChange={(collection) => setFilters((prev) => ({ ...prev, collection }))}
          />
        ) : null}
        {kinds.length > 1 ? (
          <MerchSelect
            value={filters.kind}
            ariaLabel={copy.kind}
            placeholder={copy.allKinds}
            options={kinds.map((item) => ({ value: item, label: kindLabel(item) }))}
            onChange={(kind) => setFilters((prev) => ({ ...prev, kind }))}
          />
        ) : null}
        <MerchSelect
          value={filters.availability}
          ariaLabel={copy.availability}
          placeholder={copy.anyAvailability}
          options={[
            { value: 'in_stock', label: copy.inStockOnly },
            { value: 'out', label: copy.outOnly },
          ]}
          onChange={(availability) => setFilters((prev) => ({ ...prev, availability }))}
        />
        {filtered ? (
          <button type="button" className="bh-merch-reset" onClick={() => setFilters(emptyFilters)}>
            {copy.resetFilters}
          </button>
        ) : null}
      </div>

      {state.loading && !state.data ? <CatalogSkeleton /> : null}

      {state.data ? (
        <div className={`bh-merch-results${state.loading ? ' is-pending' : ''}`} key={state.loading ? 'pending' : filterKey}>
          {!items.length ? (
            <div className="bh-merch-empty-state">
              <p className="bh-merch-collection">{copy.catalogue}</p>
              <h2>{filtered ? copy.emptyFiltered : copy.empty}</h2>
              <p>{filtered ? copy.emptyFilteredBody : copy.emptyBody}</p>
              {filtered ? (
                <button type="button" className="bh-merch-order" onClick={() => setFilters(emptyFilters)}>
                  {copy.resetFilters}
                </button>
              ) : null}
            </div>
          ) : null}

          {showFeatured ? (
            <section className="bh-merch-featured" aria-labelledby="bh-merch-featured-title">
              <div className="bh-merch-section-head">
                <h2 id="bh-merch-featured-title">{copy.featured}</h2>
                <p>{copy.featuredLead}</p>
              </div>
              {featured.length === 1 ? (
                <FeaturedSpotlight item={featured[0]} locale={locale} copy={copy} />
              ) : (
                <div className={`bh-merch-feature-grid${featured.length === 2 ? ' is-duo' : ''}`}>
                  {featured.map((item, index) => (
                    <ProductCard key={`f-${item.id}`} item={item} locale={locale} copy={copy} featured index={index} />
                  ))}
                </div>
              )}
            </section>
          ) : null}

          {catalogue.length ? (
            <section className="bh-merch-catalogue" aria-labelledby="bh-merch-all-title">
              <div className="bh-merch-section-head">
                <h2 id="bh-merch-all-title">{filtered ? copy.results : copy.catalogue}</h2>
                <p>
                  {catalogue.length} {catalogue.length > 1 ? copy.pieces : copy.piece}
                </p>
              </div>
              <div className="bh-merch-grid" data-count={Math.min(catalogue.length, 3)}>
                {catalogue.map((item, index) => (
                  <ProductCard key={item.id} item={item} locale={locale} copy={copy} index={index} />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

const MerchShot = ({ src, priority = false, sizes = '(max-width: 560px) 100vw, 360px' }) => {
  const [ready, setReady] = useState(false)
  return (
    <span className={`bh-merch-shot${ready || !src ? ' is-ready' : ''}`}>
      {src ? (
        <MerchImage
          src={src}
          alt=""
          widths={MERCH_WIDTHS.card}
          sizes={sizes}
          width={800}
          height={1000}
          priority={priority}
          lazy={!priority}
          onLoad={() => setReady(true)}
        />
      ) : null}
    </span>
  )
}

const priceLine = (item, locale) => (
  <span className="bh-merch-price" dir="ltr">
    {formatShopPrice(item.price, locale)}
    {item.compareAtPrice ? <s>{formatShopPrice(item.compareAtPrice, locale)}</s> : null}
  </span>
)

const FeaturedSpotlight = ({ item, locale, copy }) => (
  <A className="bh-merch-spotlight" href={`/merchandising/${item.slug}`}>
    <div className="bh-merch-spotlight-media">
      <MerchShot src={item.cover} priority sizes="(max-width: 980px) 100vw, 560px" />
    </div>
    <div className="bh-merch-spotlight-copy">
      <p className="bh-merch-collection">{item.collectionTitle || categoryLabel(item.category, locale) || copy.defaultCollection}</p>
      <h3>{displayTitle(item.title)}</h3>
      {item.summary ? <p>{item.summary}</p> : null}
      <div className="bh-merch-spotlight-meta">
        {priceLine(item, locale)}
        <span className={`bh-merch-badge${item.inStock ? '' : ' is-out'}`}>{item.inStock ? copy.inStock : copy.outOnly}</span>
      </div>
      <span className="bh-merch-order">{copy.viewPiece}</span>
    </div>
  </A>
)

const ProductCard = ({ item, locale, copy, featured = false, index = 0 }) => (
  <A className={`bh-merch-card${featured ? ' is-featured' : ''}`} href={`/merchandising/${item.slug}`} style={{ '--i': index }}>
    <div className="bh-merch-card-media">
      <MerchShot src={item.cover} priority={index === 0 && !featured} />
      <span className={`bh-merch-badge${item.inStock ? '' : ' is-out'}`}>{item.inStock ? copy.inStock : copy.outOnly}</span>
    </div>
    <div className="bh-merch-card-body">
      <small>{item.collectionTitle || categoryLabel(item.category, locale) || copy.kinds?.[item.kind] || copy.defaultCollection}</small>
      <strong>{displayTitle(item.title)}</strong>
      {priceLine(item, locale)}
    </div>
  </A>
)

const CatalogSkeleton = () => (
  <div className="bh-merch-skel is-catalog" aria-busy="true" aria-live="polite">
    <div className="bh-merch-skel-hero">
      <i />
      <div>
        <i />
        <i />
        <i />
      </div>
    </div>
    <div className="bh-merch-skel-grid">
      <i />
      <i />
      <i />
    </div>
  </div>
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
    <div className={`bh-merch${slug ? ' is-pdp' : ''}${cartOpen ? ' is-cart-open' : ''}`}>
      {slug ? <ProductPage slug={slug} onOpenCart={openCart} onSettings={onSettings} /> : <Catalog onSettings={onSettings} />}
      {count && !cartOpen ? (
        <button type="button" className="bh-merch-cart-btn" onClick={openCart} aria-label={copy.openCart}>
          <span>{copy.cart}</span>
          <strong key={count}>{count}</strong>
        </button>
      ) : null}
      <MerchCartDrawer open={cartOpen} onClose={closeCart} settings={settings} />
    </div>
  )
}

export default Merchandising
