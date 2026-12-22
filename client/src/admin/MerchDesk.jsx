import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { adminApi } from './api'
import { AdmSelect, AdmUpload, CmsSwitch, CmdField, DeskShell } from './FormControls'
import { ChevronIcon } from './icons'
import { MERCH_COPY } from './merchCopy'
import { MerchVariantEditor } from './MerchVariantEditor'
import { slugify } from './merchVariants'
import { ErrorState, LoadingState } from './parts'

const emptyProduct = () => ({
  title: '',
  slug: '',
  summary: '',
  description: '',
  kind: 'clothing',
  category: '',
  collection: null,
  collectionSlug: '',
  collectionTitle: '',
  basePrice: 0,
  compareAtPrice: null,
  currency: 'MAD',
  images: [],
  attributes: [],
  variants: [{ id: 'default', sku: '', attributes: {}, price: 0, compareAtPrice: null, stock: 0, available: true, images: [] }],
  sections: { specs: '', sizeGuide: '', care: '', delivery: '', solidarity: '' },
  missionSlug: '',
  featured: false,
  published: false,
  sort: 0,
})

const money = (value, currency = 'MAD') => `${Math.round(Number(value) || 0)} ${currency}`

const advancedKeysFor = (kind) =>
  kind === 'clothing' || kind === 'accessory' || kind === 'limited' || kind === 'seasonal'
    ? ['specs', 'sizeGuide', 'care', 'delivery', 'solidarity']
    : ['specs', 'delivery', 'solidarity']

export const MerchDesk = ({ intent, can }) => {
  const { locale } = useI18n()
  const copy = MERCH_COPY[locale] || MERCH_COPY.fr
  const tabs = useMemo(() => {
    const list = []
    if (can('merch.analytics') || can('merch.orders') || can('merch.finance') || can('merch.products')) list.push('overview')
    if (can('merch.products')) list.push('products')
    if (can('merch.collections')) list.push('collections')
    if (can('merch.inventory') || can('merch.products')) list.push('inventory')
    if (can('merch.orders') || can('merch.finance')) list.push('orders')
    if (can('merch.settings')) list.push('settings')
    return list
  }, [can])

  const [tab, setTab] = useState(intent?.tab || tabs[0] || 'overview')
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [summary, setSummary] = useState(null)
  const [products, setProducts] = useState(null)
  const [collections, setCollections] = useState(null)
  const [inventory, setInventory] = useState(null)
  const [orders, setOrders] = useState(null)
  const [settings, setSettings] = useState(null)
  const [editing, setEditing] = useState(null)
  const [order, setOrder] = useState(null)
  const [orderQuery, setOrderQuery] = useState('')
  const [orderWindow, setOrderWindow] = useState('')
  const [productQuery, setProductQuery] = useState('')
  const [progress, setProgress] = useState(null)
  const [slugOpen, setSlugOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [adjust, setAdjust] = useState({ productId: '', variantId: '', delta: '', note: '' })
  const [collectionForm, setCollectionForm] = useState({ title: '', slug: '', description: '', coverSrc: '', published: false, sort: 0 })
  const [collectionEditing, setCollectionEditing] = useState(false)
  const filteredProducts = useMemo(() => {
    const needle = productQuery.trim().toLowerCase()
    if (!needle) return products || []
    return (products || []).filter((item) =>
      [item.title, item.slug, item.category, item.collectionTitle].some((value) => String(value || '').toLowerCase().includes(needle)),
    )
  }, [products, productQuery])

  const flash = (message) => {
    setNotice(message)
    setTimeout(() => setNotice(''), 2200)
  }

  const loadSummary = () => adminApi.merchSummary().then(setSummary).catch(setError)
  const loadProducts = () => adminApi.merchProducts().then((data) => setProducts(data.items || [])).catch(setError)
  const loadCollections = () => adminApi.merchCollections().then((data) => setCollections(data.items || [])).catch(setError)
  const loadInventory = () => adminApi.merchInventory().then((data) => setInventory(data.items || [])).catch(setError)
  const loadOrders = () => adminApi.merchOrders({ q: orderQuery, paymentWindow: orderWindow }).then((data) => setOrders(data.items || [])).catch(setError)
  const loadSettings = () => adminApi.merchSettings().then((data) => setSettings(data.settings)).catch(setError)

  useEffect(() => {
    if (intent?.tab && tabs.includes(intent.tab)) setTab(intent.tab)
    if (intent?.orderId) {
      setTab('orders')
      adminApi.merchOrder(intent.orderId).then((data) => setOrder(data.item)).catch(() => {})
    }
  }, [intent, tabs])

  useEffect(() => {
    setError(null)
    if (tab === 'overview') loadSummary()
    if (tab === 'products') {
      loadProducts()
      loadCollections()
    }
    if (tab === 'collections') loadCollections()
    if (tab === 'inventory') loadInventory()
    if (tab === 'orders') loadOrders()
    if (tab === 'settings') loadSettings()
    // loadOrders closes over the latest query and payment window
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, orderWindow, orderQuery])

  if (!tabs.length) return <DeskShell title={copy.title} lead={copy.noAccess} />

  const uploadImage = async (file) => {
    if (!file) return null
    setProgress(0)
    try {
      const data = await adminApi.uploadMerchMedia(file, (ratio) => setProgress(Math.round(ratio * 100)))
      return data.src || data.url || data.path
    } finally {
      setProgress(null)
    }
  }

  const saveProduct = async () => {
    setBusy(true)
    try {
      const body = {
        ...editing,
        slug: editing.slug || slugify(editing.title),
        variants: (editing.variants || []).map((variant) => ({
          ...variant,
          sku: variant.sku || `${slugify(editing.title || 'item')}-${variant.id}`.slice(0, 80),
          price: Number(variant.price ?? editing.basePrice) || 0,
        })),
      }
      const { item } = await adminApi.saveMerchProduct(body)
      setProducts((list) => {
        const rest = (list || []).filter((row) => row.id !== item.id)
        return [item, ...rest]
      })
      setEditing(item)
      flash(copy.saved)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const openWhatsApp = (item) => {
    const phone = String(item.customer?.phone || '').replace(/\D/g, '')
    const lines = (item.lines || []).map((line) => `• ${line.title} ×${line.quantity}`).join('\n')
    const message = encodeURIComponent(
      `Brotherhood — ${item.reference}\n${item.customer?.firstName || ''} ${item.customer?.lastName || ''}\n${item.customer?.phone || ''}\n${copy.statuses[item.status] || item.status}\n${item.plannedPaymentDate ? `${copy.plannedPayment}: ${item.plannedPaymentDate}\n` : ''}${lines}\nTotal: ${money(item.total, item.currency)}`,
    )
    window.open(`https://wa.me/${phone}?text=${message}`, '_blank', 'noopener,noreferrer')
  }

  const kindOptions = Object.entries(copy.kinds).map(([value, label]) => ({ value, label }))
  const collectionOptions = (collections || []).map((item) => ({ value: item.id, label: item.title }))

  const startCreate = () => {
    setEditing(emptyProduct())
    setSlugOpen(false)
    setMoreOpen(false)
  }

  const startEdit = (item) => {
    setEditing(item)
    setSlugOpen(false)
    setMoreOpen(false)
  }

  /* —— Full-width product editor (StoryEditor pattern) —— */
  if (editing && tab === 'products') {
    return (
      <div className="cms-editor mh-cms-editor">
        <header className="cms-editor-head">
          <button type="button" className="adm-link cms-back" onClick={() => setEditing(null)}>
            <ChevronIcon className="cms-chevron is-back" />
            {copy.back}
          </button>
          <div className="cms-editor-title">
            <p className="kicker">{copy.kinds[editing.kind] || copy.tabs.products}</p>
            <h1 className="adm-title" dir="auto">
              {editing.id ? editing.title || copy.edit : copy.create}
            </h1>
            <p className="cms-editor-pills">
              <span className={`cms-pill ${editing.published ? 'is-live' : 'is-draft'}`}>
                {editing.published ? copy.publish : copy.draft}
              </span>
              {editing.featured ? <span className="cms-pill is-featured">{copy.featured}</span> : null}
            </p>
          </div>
        </header>

        {notice ? (
          <p className="adm-banner is-ok" role="status">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="adm-banner is-bad" role="alert">
            <span>{error.message || String(error)}</span>
            <button type="button" className="adm-link" onClick={() => setError(null)}>
              ✕
            </button>
          </p>
        ) : null}

        <div className="cms-editor-grid">
          <div className="cms-editor-main">
            <section className="adm-panel cms-section" aria-labelledby="mh-basics">
              <h2 id="mh-basics">{copy.sectionGeneral}</h2>
              <div className="cms-fields">
                <CmdField label={copy.productTitle} wide>
                  <input
                    value={editing.title}
                    maxLength={140}
                    dir="auto"
                    required
                    onChange={(event) =>
                      setEditing((prev) => ({
                        ...prev,
                        title: event.target.value,
                        slug: prev.id || slugOpen ? prev.slug : slugify(event.target.value),
                      }))
                    }
                  />
                </CmdField>
                <CmdField label={copy.kind}>
                  <AdmSelect
                    value={editing.kind}
                    options={kindOptions}
                    clearable={false}
                    onChange={(value) => setEditing((prev) => ({ ...prev, kind: value || 'other' }))}
                  />
                </CmdField>
                <CmdField label={copy.category}>
                  <input value={editing.category || ''} onChange={(event) => setEditing((prev) => ({ ...prev, category: event.target.value }))} />
                </CmdField>
                <CmdField label={copy.summary} wide hint={`${(editing.summary || '').length} / 280`}>
                  <textarea
                    rows={3}
                    maxLength={280}
                    value={editing.summary || ''}
                    onChange={(event) => setEditing((prev) => ({ ...prev, summary: event.target.value }))}
                  />
                </CmdField>
                <CmdField label={copy.description} wide>
                  <textarea
                    rows={6}
                    value={editing.description || ''}
                    onChange={(event) => setEditing((prev) => ({ ...prev, description: event.target.value }))}
                  />
                </CmdField>
              </div>
              <div className="mh-slug-row">
                <CmsSwitch checked={slugOpen} onChange={setSlugOpen} title={slugOpen ? copy.editSlug : copy.autoSlug} />
                {slugOpen ? (
                  <CmdField label={copy.slug} hint={`/merchandising/${editing.slug || '…'}`} wide>
                    <input
                      value={editing.slug}
                      dir="ltr"
                      spellCheck={false}
                      onChange={(event) => setEditing((prev) => ({ ...prev, slug: slugify(event.target.value) }))}
                      required
                    />
                  </CmdField>
                ) : (
                  <p className="cms-field-hint" dir="ltr">
                    /merchandising/{editing.slug || slugify(editing.title) || '…'}
                  </p>
                )}
              </div>
            </section>

            <section className="adm-panel cms-section" aria-labelledby="mh-media">
              <h2 id="mh-media">
                {copy.sectionMedia} <span className="cms-count">{(editing.images || []).length}</span>
              </h2>
              <div className="desk-media-grid">
                {(editing.images || []).map((image, index) => (
                  <div key={`${image.src}-${index}`} className={`desk-media-card${index === 0 ? ' is-cover' : ''}`}>
                    <img src={image.src} alt="" />
                    <div className="desk-media-tools">
                      {index === 0 ? (
                        <span className="mh-pill">{copy.cover}</span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() =>
                            setEditing((prev) => {
                              const images = [...prev.images]
                              const [item] = images.splice(index, 1)
                              images.unshift(item)
                              return { ...prev, images }
                            })
                          }
                        >
                          {copy.makeCover}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setEditing((prev) => ({ ...prev, images: prev.images.filter((_, i) => i !== index) }))}
                      >
                        {copy.delete}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <AdmUpload
                label={copy.upload}
                accept="image/jpeg,image/png,image/webp"
                multiple
                progress={progress}
                hint={copy.imagesHint}
                onFiles={async (files) => {
                  for (const file of files) {
                    const src = await uploadImage(file)
                    if (src) setEditing((prev) => ({ ...prev, images: [...(prev.images || []), { src, alt: prev.title }] }))
                  }
                }}
              />
            </section>

            <section className="adm-panel cms-section" aria-labelledby="mh-pricing">
              <h2 id="mh-pricing">{copy.sectionPricing}</h2>
              <div className="cms-fields">
                <CmdField label={copy.basePrice}>
                  <input
                    type="number"
                    min="0"
                    value={editing.basePrice ?? 0}
                    onChange={(event) => setEditing((prev) => ({ ...prev, basePrice: Number(event.target.value) }))}
                  />
                </CmdField>
                <CmdField label={copy.compareAt}>
                  <input
                    type="number"
                    min="0"
                    value={editing.compareAtPrice ?? ''}
                    onChange={(event) =>
                      setEditing((prev) => ({ ...prev, compareAtPrice: event.target.value === '' ? null : Number(event.target.value) }))
                    }
                  />
                </CmdField>
                <CmdField label={copy.sort}>
                  <input type="number" value={editing.sort ?? 0} onChange={(event) => setEditing((prev) => ({ ...prev, sort: Number(event.target.value) }))} />
                </CmdField>
                <CmdField label={copy.collection} wide>
                  <AdmSelect
                    value={editing.collection || ''}
                    options={collectionOptions}
                    search
                    onChange={(value) => {
                      const col = (collections || []).find((item) => item.id === value)
                      setEditing((prev) => ({
                        ...prev,
                        collection: col?.id || null,
                        collectionSlug: col?.slug || '',
                        collectionTitle: col?.title || '',
                      }))
                    }}
                  />
                </CmdField>
              </div>
            </section>

            <section className="adm-panel cms-section" aria-labelledby="mh-variants">
              <h2 id="mh-variants">{copy.sectionVariants}</h2>
              <MerchVariantEditor product={editing} onChange={setEditing} copy={copy} onUpload={uploadImage} progress={progress} compact />
            </section>

            <section className="adm-panel cms-section" aria-labelledby="mh-more">
              <button type="button" className="mh-disclose" aria-expanded={moreOpen} onClick={() => setMoreOpen((value) => !value)}>
                <h2 id="mh-more">{copy.sectionMore}</h2>
                <ChevronIcon className={moreOpen ? '' : 'is-back'} />
              </button>
              {moreOpen ? (
                <div className="cms-fields">
                  {advancedKeysFor(editing.kind).map((key) => (
                    <CmdField key={key} label={copy[key] || key} wide>
                      <textarea
                        rows={3}
                        value={editing.sections?.[key] || ''}
                        onChange={(event) =>
                          setEditing((prev) => ({ ...prev, sections: { ...prev.sections, [key]: event.target.value } }))
                        }
                      />
                    </CmdField>
                  ))}
                </div>
              ) : null}
            </section>
          </div>

          <aside className="cms-editor-side">
            <section className="adm-panel cms-section cms-publish" aria-labelledby="mh-publish">
              <h2 id="mh-publish">{copy.sectionPublish}</h2>
              <CmsSwitch
                checked={Boolean(editing.published)}
                onChange={(value) => setEditing((prev) => ({ ...prev, published: value }))}
                title={copy.publish}
                hint={copy.publishHint}
              />
              <CmsSwitch
                checked={Boolean(editing.featured)}
                onChange={(value) => setEditing((prev) => ({ ...prev, featured: value }))}
                title={copy.featured}
                hint={copy.featuredHint}
              />
              <div className="cms-publish-actions">
                <button type="button" className="btn btn-primary" onClick={saveProduct} disabled={busy} aria-busy={busy}>
                  {busy ? copy.saving : copy.save}
                </button>
                {editing.id ? (
                  <a className="btn" href={`/merchandising/${editing.slug}`} target="_blank" rel="noreferrer">
                    {copy.preview}
                  </a>
                ) : null}
              </div>
              {editing.id ? (
                <div className="mh-side-links">
                  <button
                    type="button"
                    className="adm-link"
                    onClick={async () => {
                      const { item } = await adminApi.duplicateMerchProduct(editing.id)
                      setProducts((list) => [item, ...(list || [])])
                      setEditing(item)
                      flash(copy.saved)
                    }}
                  >
                    {copy.duplicate}
                  </button>
                  <button
                    type="button"
                    className="adm-link cms-delete"
                    onClick={async () => {
                      if (!window.confirm(copy.confirmDelete)) return
                      await adminApi.deleteMerchProduct(editing.id)
                      setProducts((list) => (list || []).filter((row) => row.id !== editing.id))
                      setEditing(null)
                    }}
                  >
                    {copy.delete}
                  </button>
                </div>
              ) : null}
            </section>
          </aside>
        </div>

        <div className="cms-savebar">
          <span />
          <button type="button" className="btn btn-primary btn-sm" onClick={saveProduct} disabled={busy}>
            {busy ? copy.saving : copy.save}
          </button>
        </div>
      </div>
    )
  }

  return (
    <DeskShell
      title={copy.title}
      lead={copy.lead}
      notice={notice}
      error={error}
      onDismissError={() => setError(null)}
      actions={
        tab === 'products' && can('merch.products') ? (
          <button type="button" className="btn btn-primary" onClick={startCreate}>
            {copy.create}
          </button>
        ) : tab === 'collections' && can('merch.collections') ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setCollectionForm({ title: '', slug: '', description: '', coverSrc: '', published: false, sort: 0 })
              setCollectionEditing(true)
            }}
          >
            {copy.create}
          </button>
        ) : null
      }
    >
      <div className="adm-tabs" role="tablist">
        {tabs.map((key) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {copy.tabs[key]}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        !summary ? (
          <LoadingState label={copy.loading} rows={4} />
        ) : (
          <div className="desk-kpi">
            <article>
              <p className="kicker">{copy.orders}</p>
              <strong>{summary.counts?.orders || 0}</strong>
              <span>
                {copy.newOrders}: {summary.counts?.newOrders || 0}
              </span>
            </article>
            <article>
              <p className="kicker">{copy.products}</p>
              <strong>{summary.counts?.products || 0}</strong>
              <span>
                {copy.published}: {summary.counts?.published || 0}
              </span>
            </article>
            {can('merch.finance') || can('merch.analytics') ? (
              <>
                <article>
                  <p className="kicker">{copy.moneyConfirmed}</p>
                  <strong>{money(summary.money?.confirmedPayment, summary.money?.currency)}</strong>
                </article>
                <article>
                  <p className="kicker">{copy.moneyPending}</p>
                  <strong>{money(summary.money?.pendingPayment, summary.money?.currency)}</strong>
                </article>
              </>
            ) : null}
          </div>
        )
      ) : null}

      {tab === 'products' ? (
        <div className="mh-browse">
          <div className="mh-browse-toolbar">
            <input
              className="desk-search"
              value={productQuery}
              onChange={(event) => setProductQuery(event.target.value)}
              placeholder={copy.searchProducts}
              aria-label={copy.searchProducts}
            />
          </div>
          {!products ? (
            <LoadingState label={copy.loading} rows={5} />
          ) : filteredProducts.length ? (
            <ul className="mh-product-grid">
              {filteredProducts.map((item) => (
                <li key={item.id}>
                  <button type="button" className="mh-product-card" onClick={() => startEdit(item)}>
                    <div className="mh-product-thumb">
                      {item.images?.[0]?.src ? <img src={item.images[0].src} alt="" /> : <span />}
                    </div>
                    <div className="mh-product-meta">
                      <strong dir="auto">{item.title}</strong>
                      <span>
                        {item.published ? copy.publish : copy.draft} · {money(item.basePrice, item.currency)}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="desk-empty mh-empty-cta">
              <p>{copy.emptyProducts}</p>
              {can('merch.products') ? (
                <button type="button" className="btn btn-primary" onClick={startCreate}>
                  {copy.create}
                </button>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      {tab === 'collections' ? (
        collectionEditing ? (
          <div className="cms-editor mh-cms-editor">
            <header className="cms-editor-head">
              <button type="button" className="adm-link cms-back" onClick={() => setCollectionEditing(false)}>
                <ChevronIcon className="cms-chevron is-back" />
                {copy.tabs.collections}
              </button>
              <div className="cms-editor-title">
                <h1 className="adm-title">{collectionForm.id ? collectionForm.title || copy.edit : copy.create}</h1>
              </div>
            </header>
            <form
              className="adm-panel cms-section"
              onSubmit={async (event) => {
                event.preventDefault()
                setBusy(true)
                try {
                  const body = { ...collectionForm, slug: collectionForm.slug || slugify(collectionForm.title) }
                  const { item } = await adminApi.saveMerchCollection(body)
                  setCollections((list) => {
                    const rest = (list || []).filter((row) => row.id !== item.id)
                    return [item, ...rest]
                  })
                  setCollectionForm(item)
                  flash(copy.saved)
                } catch (err) {
                  setError(err)
                } finally {
                  setBusy(false)
                }
              }}
            >
              <div className="cms-fields">
                <CmdField label={copy.productTitle} wide>
                  <input
                    value={collectionForm.title || ''}
                    onChange={(event) =>
                      setCollectionForm((prev) => ({
                        ...prev,
                        title: event.target.value,
                        slug: prev.id ? prev.slug : slugify(event.target.value),
                      }))
                    }
                    required
                  />
                </CmdField>
                <CmdField label={copy.slug} wide>
                  <input
                    value={collectionForm.slug || ''}
                    onChange={(event) => setCollectionForm((prev) => ({ ...prev, slug: slugify(event.target.value) }))}
                    required
                  />
                </CmdField>
                <CmdField label={copy.description} wide>
                  <textarea
                    rows={3}
                    value={collectionForm.description || ''}
                    onChange={(event) => setCollectionForm((prev) => ({ ...prev, description: event.target.value }))}
                  />
                </CmdField>
              </div>
              <CmsSwitch
                checked={Boolean(collectionForm.published)}
                onChange={(value) => setCollectionForm((prev) => ({ ...prev, published: value }))}
                title={copy.publish}
                hint={copy.publishHint}
              />
              <div className="cms-publish-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? copy.saving : copy.save}
                </button>
                {collectionForm.id ? (
                  <button
                    type="button"
                    className="adm-link cms-delete"
                    onClick={async () => {
                      if (!window.confirm(copy.confirmDelete)) return
                      await adminApi.deleteMerchCollection(collectionForm.id)
                      setCollections((list) => (list || []).filter((row) => row.id !== collectionForm.id))
                      setCollectionEditing(false)
                    }}
                  >
                    {copy.delete}
                  </button>
                ) : null}
              </div>
            </form>
          </div>
        ) : (
          <div className="mh-browse">
            {!collections ? (
              <LoadingState label={copy.loading} rows={4} />
            ) : collections.length ? (
              <ul className="mh-product-grid">
                {collections.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="mh-product-card"
                      onClick={() => {
                        setCollectionForm(item)
                        setCollectionEditing(true)
                      }}
                    >
                      <div className="mh-product-meta" style={{ padding: '1rem' }}>
                        <strong>{item.title}</strong>
                        <span>{item.published ? copy.publish : copy.draft}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="desk-empty">{copy.empty}</p>
            )}
          </div>
        )
      ) : null}

      {tab === 'inventory' ? (
        <div className="adm-panel cms-section">
          {!inventory ? (
            <LoadingState label={copy.loading} rows={5} />
          ) : (
            <>
              <div className="mh-matrix-wrap">
                <table className="mh-matrix">
                  <thead>
                    <tr>
                      <th>{copy.productTitle}</th>
                      <th>{copy.sku}</th>
                      <th>{copy.stock}</th>
                      <th>{copy.reserved}</th>
                      <th>{copy.available}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inventory.map((row) => (
                      <tr key={`${row.productId}-${row.variantId}`}>
                        <td>{row.productTitle}</td>
                        <td dir="ltr">{row.sku}</td>
                        <td>{row.stock}</td>
                        <td>{row.reserved}</td>
                        <td>{row.available}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {can('merch.inventory') ? (
                <form
                  className="mh-adjust-form"
                  onSubmit={async (event) => {
                    event.preventDefault()
                    await adminApi.adjustMerchInventory({
                      productId: adjust.productId,
                      variantId: adjust.variantId,
                      delta: Number(adjust.delta),
                      note: adjust.note,
                    })
                    flash(copy.saved)
                    loadInventory()
                    setAdjust({ productId: '', variantId: '', delta: '', note: '' })
                  }}
                >
                  <div className="cms-fields">
                    <CmdField label={copy.sku} wide>
                      <AdmSelect
                        search
                        value={adjust.productId && adjust.variantId ? `${adjust.productId}::${adjust.variantId}` : ''}
                        options={inventory.map((row) => ({
                          value: `${row.productId}::${row.variantId}`,
                          label: `${row.productTitle} · ${row.sku} (${row.available})`,
                        }))}
                        onChange={(value) => {
                          const [productId, variantId] = String(value || '').split('::')
                          setAdjust((prev) => ({ ...prev, productId: productId || '', variantId: variantId || '' }))
                        }}
                      />
                    </CmdField>
                    <CmdField label={copy.delta}>
                      <input value={adjust.delta} onChange={(event) => setAdjust((prev) => ({ ...prev, delta: event.target.value }))} required />
                    </CmdField>
                    <CmdField label={copy.reason}>
                      <input value={adjust.note} onChange={(event) => setAdjust((prev) => ({ ...prev, note: event.target.value }))} />
                    </CmdField>
                  </div>
                  <button type="submit" className="btn btn-primary btn-sm">
                    {copy.adjust}
                  </button>
                </form>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {tab === 'orders' ? (
        <div className={`desk-workspace${order ? ' is-split' : ''}`}>
          <aside className="desk-list-panel">
            <div className="desk-panel-toolbar">
              <input
                className="desk-search"
                value={orderQuery}
                onChange={(event) => setOrderQuery(event.target.value)}
                placeholder={copy.searchOrders}
                onKeyDown={(event) => event.key === 'Enter' && loadOrders()}
                aria-label={copy.searchOrders}
              />
              <button type="button" className="btn btn-ghost btn-sm" onClick={loadOrders}>
                {copy.searchOrders}
              </button>
            </div>
            <div className="desk-panel-toolbar" role="group" aria-label={copy.unpaidOnly}>
              {[
                ['', copy.paymentAll],
                ['today', copy.paymentToday],
                ['upcoming', copy.paymentUpcoming],
                ['overdue', copy.paymentOverdue],
              ].map(([value, label]) => (
                <button
                  key={value || 'all'}
                  type="button"
                  className={`btn btn-sm ${orderWindow === value ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setOrderWindow(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            {!orders ? (
              <LoadingState label={copy.loading} rows={5} />
            ) : orders.length ? (
              <ul className="adm-list desk-list">
                {orders.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`adm-list-btn${order?.id === item.id ? ' is-on' : ''}`}
                      onClick={() => adminApi.merchOrder(item.id).then((data) => setOrder(data.item))}
                    >
                      <strong dir="ltr">{item.reference}</strong>
                      <span>
                        {item.customer?.firstName} {item.customer?.lastName} · {item.customer?.phone}
                        {item.total != null ? ` · ${money(item.total, item.currency)}` : ''}
                      </span>
                      <span>
                        {copy.statuses[item.status] || item.status} · {copy.payments[item.paymentStatus] || item.paymentStatus}
                        {item.plannedPaymentDate ? ` · ${item.plannedPaymentDate}` : ''}
                        {item.createdAt ? ` · ${new Date(item.createdAt).toLocaleDateString(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-FR')}` : ''}
                      </span>
                      {(item.lines || []).length ? (
                        <span>
                          {item.lines.map((line) => `${line.title} ×${line.quantity}${line.attributes && Object.keys(line.attributes).length ? ` · ${Object.values(line.attributes).map((value) => String(value).toUpperCase()).join(' · ')}` : ''}`).join(' · ')}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="desk-empty">{copy.empty}</p>
            )}
          </aside>

          {order ? (
            <div className="desk-editor-panel">
              <div className="desk-editor-scroll">
                <div className="desk-panel-toolbar is-flush">
                  <h2 dir="ltr">{order.reference}</h2>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => openWhatsApp(order)}>
                    {copy.whatsapp}
                  </button>
                </div>
                <p>
                  {order.customer?.firstName} {order.customer?.lastName} · {order.customer?.phone}
                  {order.customer?.city ? ` · ${order.customer.city}` : ''}
                </p>
                <p>
                  {copy.createdAt}: {order.createdAt ? new Date(order.createdAt).toLocaleString(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-FR') : '—'}
                  {order.plannedPaymentDate ? ` · ${copy.plannedPayment}: ${order.plannedPaymentDate}` : ''}
                </p>
                <p>
                  {copy.status}: {copy.statuses[order.status] || order.status} · {copy.payment}: {copy.payments[order.paymentStatus] || order.paymentStatus}
                  {order.total != null ? ` · ${money(order.total, order.currency)}` : ''}
                </p>
                <ul className="adm-plain-list">
                  {(order.lines || []).map((line) => (
                    <li key={`${line.variantId}-${line.sku}`}>
                      {line.title} ×{line.quantity}
                      {line.attributes && Object.keys(line.attributes).length ? ` · ${Object.values(line.attributes).map((value) => String(value).toUpperCase()).join(' · ')}` : ''}
                      {' · '}
                      {money(line.lineTotal, order.currency)}
                    </li>
                  ))}
                </ul>
                <div className="cms-fields">
                  <CmdField label={copy.status}>
                    <AdmSelect
                      value={order.status}
                      options={Object.entries(copy.statuses).map(([value, label]) => ({ value, label }))}
                      clearable={false}
                      onChange={async (value) => {
                        const { item } = await adminApi.updateMerchOrder(order.id, { status: value })
                        setOrder(item)
                        loadOrders()
                      }}
                    />
                  </CmdField>
                  {can('merch.finance') ? (
                    <CmdField label={copy.payment}>
                      <AdmSelect
                        value={order.paymentStatus}
                        options={Object.entries(copy.payments).map(([value, label]) => ({ value, label }))}
                        clearable={false}
                        onChange={async (value) => {
                          const { item } = await adminApi.updateMerchOrder(order.id, { paymentStatus: value })
                          setOrder(item)
                          loadOrders()
                        }}
                      />
                    </CmdField>
                  ) : null}
                  <CmdField label={copy.notes} wide>
                    <textarea
                      rows={3}
                      value={order.notes || ''}
                      onChange={(event) => setOrder((prev) => ({ ...prev, notes: event.target.value }))}
                      onBlur={async () => {
                        const { item } = await adminApi.updateMerchOrder(order.id, { notes: order.notes || '' })
                        setOrder(item)
                      }}
                    />
                  </CmdField>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === 'settings' && settings ? (
        <form
          className="adm-panel cms-section mh-settings"
          onSubmit={async (event) => {
            event.preventDefault()
            setBusy(true)
            try {
              const { settings: next } = await adminApi.saveMerchSettings({
                ...settings,
                pickupLocations: String(settings.pickupLocationsText || settings.pickupLocations?.join('\n') || '')
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean),
              })
              setSettings(next)
              flash(copy.saved)
            } catch (err) {
              setError(err)
            } finally {
              setBusy(false)
            }
          }}
        >
          <CmsSwitch
            checked={settings.storeEnabled !== false}
            onChange={(value) => setSettings((prev) => ({ ...prev, storeEnabled: value }))}
            title={copy.storeEnabled}
          />
          <CmsSwitch
            checked={settings.orderingEnabled !== false}
            onChange={(value) => setSettings((prev) => ({ ...prev, orderingEnabled: value }))}
            title={copy.orderingEnabled}
          />
          <div className="cms-fields">
            <CmdField label={copy.currency}>
              <input value={settings.currency || 'MAD'} onChange={(event) => setSettings((prev) => ({ ...prev, currency: event.target.value }))} />
            </CmdField>
            <CmdField label={copy.threshold}>
              <input
                type="number"
                min="0"
                value={settings.lowStockThreshold ?? 5}
                onChange={(event) => setSettings((prev) => ({ ...prev, lowStockThreshold: Number(event.target.value) }))}
              />
            </CmdField>
            <CmdField label={copy.contactPhone}>
              <input value={settings.contactPhone || ''} onChange={(event) => setSettings((prev) => ({ ...prev, contactPhone: event.target.value }))} />
            </CmdField>
            <CmdField label={copy.contactWhatsApp}>
              <input value={settings.contactWhatsApp || ''} onChange={(event) => setSettings((prev) => ({ ...prev, contactWhatsApp: event.target.value }))} />
            </CmdField>
            <CmdField label={copy.checkoutNote} wide>
              <textarea rows={3} value={settings.checkoutNote || ''} onChange={(event) => setSettings((prev) => ({ ...prev, checkoutNote: event.target.value }))} />
            </CmdField>
            <CmdField label={copy.confirmationMessage} wide>
              <textarea
                rows={3}
                value={settings.confirmationMessage || ''}
                onChange={(event) => setSettings((prev) => ({ ...prev, confirmationMessage: event.target.value }))}
              />
            </CmdField>
            <CmdField label={copy.pickupLocations} wide>
              <textarea
                rows={4}
                value={settings.pickupLocationsText ?? (settings.pickupLocations || []).join('\n')}
                onChange={(event) => setSettings((prev) => ({ ...prev, pickupLocationsText: event.target.value }))}
              />
            </CmdField>
          </div>
          <div className="cms-publish-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? copy.saving : copy.save}
            </button>
          </div>
        </form>
      ) : null}
    </DeskShell>
  )
}
