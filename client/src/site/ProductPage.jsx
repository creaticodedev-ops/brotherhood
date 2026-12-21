import { useEffect, useMemo, useState } from 'react'
import { publicUrl } from '../config/site'
import { attributeLabel, formatMad, loadMerchProduct } from './merchApi'
import { addToCart } from './merchCart'
import { ProductGallery } from './ProductGallery'
import { A, useCopy, usePageMeta } from './ui'

const findVariant = (product, selection) => {
  const variants = product?.variants || []
  if (!variants.length) return null
  const attrs = product.attributes || []
  if (!attrs.length) return variants.find((item) => item.available) || variants[0]
  return (
    variants.find((variant) => attrs.every((attr) => String(variant.attributes?.[attr.id] || '') === String(selection[attr.id] || ''))) || null
  )
}

const optionAvailable = (product, selection, attrId, optionValue) => {
  const next = { ...selection, [attrId]: optionValue }
  return (product.variants || []).some((variant) => {
    if (variant.available === false) return false
    return (product.attributes || []).every((attr) => {
      const chosen = next[attr.id]
      if (!chosen) return true
      return String(variant.attributes?.[attr.id] || '') === String(chosen)
    })
  })
}

export const ProductPage = ({ slug, onOpenCart, onSettings }) => {
  const { pack, locale } = useCopy()
  const copy = pack.merch
  const [state, setState] = useState({ loading: true, error: null, product: null, related: [], settings: null })
  const [selection, setSelection] = useState({})
  const [quantity, setQuantity] = useState(1)
  const [added, setAdded] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setState((prev) => ({ ...prev, loading: true, error: null }))
    loadMerchProduct(slug, controller.signal)
      .then((data) => {
        const product = data.product
        const initial = {}
        for (const attr of product?.attributes || []) {
          const first = (attr.options || []).find((opt) => optionAvailable(product, initial, attr.id, opt.value || opt.id))
          if (first) initial[attr.id] = first.value || first.id
        }
        setSelection(initial)
        setQuantity(1)
        setState({ loading: false, error: null, product, related: data.related || [], settings: data.settings })
        onSettings?.(data.settings)
      })
      .catch((error) => {
        if (error.name === 'AbortError') return
        setState({ loading: false, error, product: null, related: [], settings: null })
      })
    return () => controller.abort()
  }, [slug, onSettings])

  const product = state.product
  const variant = useMemo(() => findVariant(product, selection), [product, selection])
  const images = useMemo(() => {
    const list = [...(variant?.images || []), ...(product?.images || [])]
    const seen = new Set()
    return list.filter((image) => {
      if (!image?.src || seen.has(image.src)) return false
      seen.add(image.src)
      return true
    })
  }, [product, variant])

  const price = variant?.price ?? product?.basePrice ?? 0
  const compare = variant?.compareAtPrice ?? product?.compareAtPrice
  const inStock = Boolean(variant?.available && (variant?.stock ?? 0) > 0)
  const maxStock = Math.max(0, variant?.stock || 0)

  usePageMeta(
    product ? `${product.title} — ${copy.shopName}` : copy.metaTitle,
    product?.summary || copy.metaDescription,
    product ? `/merchandising/${product.slug}` : '/merchandising',
  )

  useEffect(() => {
    if (!product) return undefined
    const script = document.createElement('script')
    script.type = 'application/ld+json'
    script.text = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.title,
      description: product.summary || product.description,
      image: images.map((image) => publicUrl(image.src)),
      sku: variant?.sku || product.slug,
      offers: {
        '@type': 'Offer',
        priceCurrency: product.currency || 'MAD',
        price: String(price),
        availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        url: publicUrl(`/merchandising/${product.slug}`),
      },
    })
    document.head.appendChild(script)
    return () => script.remove()
  }, [product, images, variant, price, inStock])

  const share = async () => {
    const url = publicUrl(`/merchandising/${product.slug}`)
    try {
      if (navigator.share) await navigator.share({ title: product.title, text: product.summary, url })
      else {
        await navigator.clipboard.writeText(url)
        setAdded('shared')
        setTimeout(() => setAdded(false), 1600)
      }
    } catch {
      /* cancelled */
    }
  }

  const order = () => {
    if (!product || !variant || !inStock) return
    addToCart({
      productId: product.id,
      variantId: variant.id,
      slug: product.slug,
      title: product.title,
      sku: variant.sku,
      attributes: variant.attributes,
      image: images[0]?.src || '',
      unitPrice: price,
      quantity,
      maxStock,
      currency: product.currency || 'MAD',
    })
    setAdded(true)
    setTimeout(() => setAdded(false), 1400)
    onOpenCart?.()
  }

  if (state.loading) {
    return (
      <div className="container bh-merch-top">
        <div className="bh-merch-skel" aria-busy="true">
          <i />
          <i />
          <i />
        </div>
      </div>
    )
  }

  if (!product) {
    return (
      <div className="container bh-merch-top bh-merch-error">
        <h1>{copy.notFound}</h1>
        <A href="/merchandising">{copy.backToShop}</A>
      </div>
    )
  }

  const sections = [
    ['description', product.description, copy.description],
    ['specs', product.sections?.specs, copy.specs],
    ['sizeGuide', product.sections?.sizeGuide, copy.sizeGuide],
    ['care', product.sections?.care, copy.care],
    ['delivery', product.sections?.delivery, copy.deliveryInfo],
    ['solidarity', product.sections?.solidarity, copy.solidarity],
  ].filter(([, value]) => value)

  const moneyLabel = formatMad(price, product.currency || 'MAD', locale).replace(/\s*MAD\s*/i, ' DH').replace(/MADirhams?/i, 'DH')

  return (
    <div className="bh-merch-top">
      <div className="container">
        <nav className="bh-merch-crumb" aria-label={copy.breadcrumb}>
          <A href="/merchandising">{copy.shopName}</A>
          <span aria-hidden="true">/</span>
          <span>{product.title}</span>
        </nav>

        <div className="bh-merch-hero">
          <ProductGallery
            images={images}
            title={product.title}
            labels={{
              fullscreen: copy.fullscreen,
              image: copy.image,
              close: copy.close,
              zoomIn: copy.zoomIn,
              zoomOut: copy.zoomOut,
              resetZoom: copy.resetZoom,
              prev: copy.prevImage,
              next: copy.nextImage,
            }}
          />

          <div className="bh-merch-info">
            <p className="bh-merch-collection">{product.collectionTitle || copy.defaultCollection}</p>
            <h1 className="bh-merch-title">{product.title}</h1>
            <p className="bh-merch-price">
              <span dir="ltr">{locale === 'fr' ? `${Math.round(price)} DH` : moneyLabel}</span>
              {compare && compare > price ? <s dir="ltr">{locale === 'fr' ? `${Math.round(compare)} DH` : formatMad(compare, product.currency || 'MAD', locale)}</s> : null}
            </p>
            {product.summary ? <p className="bh-merch-summary">{product.summary}</p> : null}

            {(product.attributes || []).map((attr) => (
              <div key={attr.id} className="bh-merch-field">
                <div className="bh-merch-field-head">
                  <p className="bh-merch-label">{attr.name}</p>
                  {attr.kind === 'size' && product.sections?.sizeGuide ? (
                    <button type="button" className="bh-merch-guide" onClick={() => document.getElementById('bh-merch-size-guide')?.scrollIntoView({ behavior: 'smooth' })}>
                      {copy.sizeGuideLink}
                    </button>
                  ) : null}
                </div>
                <div className={attr.kind === 'color' ? 'bh-merch-swatches' : 'bh-merch-sizes'} role="listbox" aria-label={attr.name}>
                  {(attr.options || []).map((opt) => {
                    const value = opt.value || opt.id
                    const active = selection[attr.id] === value
                    const enabled = optionAvailable(product, selection, attr.id, value)
                    if (attr.kind === 'color') {
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          className={`bh-merch-swatch${active ? ' is-active' : ''}`}
                          style={{ '--swatch': opt.hex || '#111' }}
                          disabled={!enabled}
                          aria-label={opt.label}
                          aria-pressed={active}
                          onClick={() => setSelection((prev) => ({ ...prev, [attr.id]: value }))}
                        >
                          <i />
                        </button>
                      )
                    }
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`bh-merch-size${active ? ' is-active' : ''}`}
                        disabled={!enabled}
                        aria-pressed={active}
                        onClick={() => setSelection((prev) => ({ ...prev, [attr.id]: value }))}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}

            <div className="bh-merch-field">
              <p className="bh-merch-label">{copy.quantity}</p>
              <div className="bh-merch-qty" role="group" aria-label={copy.quantity}>
                <button type="button" aria-label={copy.decrease} onClick={() => setQuantity((n) => Math.max(1, n - 1))}>
                  −
                </button>
                <span>{quantity}</span>
                <button type="button" aria-label={copy.increase} onClick={() => setQuantity((n) => Math.min(Math.max(1, maxStock), n + 1))} disabled={!inStock}>
                  +
                </button>
              </div>
            </div>

            <p className={`bh-merch-stock${inStock ? '' : ' is-out'}`}>
              {inStock ? copy.inStock.replace('{{n}}', String(maxStock)) : copy.outOfStock}
              {variant && attributeLabel(variant.attributes) ? ` · ${attributeLabel(variant.attributes)}` : ''}
            </p>

            <div className="bh-merch-sticky">
              <div className="bh-merch-actions">
                <button type="button" className="bh-merch-order" disabled={!inStock || state.settings?.orderingEnabled === false} onClick={order}>
                  <span>{added === true ? copy.added : state.settings?.orderingEnabled === false ? copy.orderingClosed : copy.order}</span>
                  <span aria-hidden="true">→</span>
                </button>
                <button type="button" className="bh-merch-share" onClick={share}>
                  <ShareIcon />
                  <span>{added === 'shared' ? copy.copied : copy.share}</span>
                </button>
              </div>
            </div>

            {sections.length ? (
              <div className="bh-merch-sections">
                {sections.map(([key, value, label]) => (
                  <details key={key} id={key === 'sizeGuide' ? 'bh-merch-size-guide' : undefined} open={key === 'description'}>
                    <summary>{label}</summary>
                    <p>{value}</p>
                  </details>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <aside className="bh-merch-banner">
          <h2>{copy.bannerTitle}</h2>
          <p>{product.sections?.solidarity || copy.bannerBody}</p>
        </aside>

        {state.related?.length ? (
          <section className="bh-merch-related" aria-labelledby="bh-merch-related-title">
            <h2 id="bh-merch-related-title">{copy.related}</h2>
            <div className="bh-merch-related-grid">
              {state.related.map((item) => (
                <A key={item.id} className="bh-merch-card" href={`/merchandising/${item.slug}`}>
                  <div className="bh-merch-card-media">{item.cover ? <img src={item.cover} alt="" loading="lazy" /> : null}</div>
                  <div className="bh-merch-card-body">
                    <strong>{item.title}</strong>
                    <span dir="ltr">{locale === 'fr' ? `${Math.round(item.price)} DH` : formatMad(item.price, item.currency || 'MAD', locale)}</span>
                  </div>
                </A>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  )
}

const ShareIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M4 8a1.75 1.75 0 1 0 0-3.5A1.75 1.75 0 0 0 4 8Zm8-4.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5ZM12 14.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5Z" stroke="currentColor" strokeWidth="1.3" />
    <path d="M5.5 5.6 10 3.4M5.6 8.3l4.9 3" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
)
