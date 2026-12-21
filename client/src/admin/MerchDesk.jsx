import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { adminApi } from './api'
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

const Field = ({ label, children }) => (
  <label className="adm-field">
    <span>{label}</span>
    {children}
  </label>
)

const money = (value, currency = 'MAD') => `${Math.round(Number(value) || 0)} ${currency}`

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
  const [progress, setProgress] = useState(null)
  const [adjust, setAdjust] = useState({ productId: '', variantId: '', delta: '', note: '' })
  const [collectionForm, setCollectionForm] = useState({ title: '', slug: '', description: '', coverSrc: '', published: false, sort: 0 })

  const flash = (message) => {
    setNotice(message)
    setTimeout(() => setNotice(''), 2200)
  }

  const loadSummary = () =>
    adminApi
      .merchSummary()
      .then((data) => setSummary(data))
      .catch(setError)

  const loadProducts = () =>
    adminApi
      .merchProducts()
      .then((data) => setProducts(data.items || []))
      .catch(setError)

  const loadCollections = () =>
    adminApi
      .merchCollections()
      .then((data) => setCollections(data.items || []))
      .catch(setError)

  const loadInventory = () =>
    adminApi
      .merchInventory()
      .then((data) => setInventory(data.items || []))
      .catch(setError)

  const loadOrders = () =>
    adminApi
      .merchOrders({ q: orderQuery })
      .then((data) => setOrders(data.items || []))
      .catch(setError)

  const loadSettings = () =>
    adminApi
      .merchSettings()
      .then((data) => setSettings(data.settings))
      .catch(setError)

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
  }, [tab])

  if (!tabs.length) {
    return (
      <section className="adm-view">
        <header className="adm-view-head">
          <h1>{copy.title}</h1>
          <p className="adm-lead">{copy.noAccess}</p>
        </header>
      </section>
    )
  }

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

  const saveProduct = async (event) => {
    event.preventDefault()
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
      `Brotherhood — ${item.reference}\n${item.customer?.firstName || ''} ${item.customer?.lastName || ''}\n${copy.statuses[item.status] || item.status}\n${lines}\nTotal: ${money(item.total, item.currency)}`,
    )
    window.open(`https://wa.me/${phone}?text=${message}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <section className="adm-view">
      <header className="adm-view-head">
        <div>
          <h1>{copy.title}</h1>
          <p className="adm-lead">{copy.lead}</p>
        </div>
        {notice ? <p className="adm-toast-inline">{notice}</p> : null}
      </header>

      <div className="adm-tabs" role="tablist">
        {tabs.map((key) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {copy.tabs[key]}
          </button>
        ))}
      </div>

      {error ? <ErrorState error={error} onRetry={() => setError(null)} /> : null}

      {tab === 'overview' ? (
        !summary ? (
          <LoadingState label={copy.loading} rows={4} />
        ) : (
          <div className="adm-grid is-stats">
            <article className="adm-card">
              <p className="kicker">{copy.orders}</p>
              <strong>{summary.counts?.orders || 0}</strong>
              <span>
                {copy.newOrders}: {summary.counts?.newOrders || 0}
              </span>
            </article>
            <article className="adm-card">
              <p className="kicker">{copy.products}</p>
              <strong>{summary.counts?.products || 0}</strong>
              <span>
                {copy.published}: {summary.counts?.published || 0}
              </span>
            </article>
            {can('merch.finance') || can('merch.analytics') ? (
              <>
                <article className="adm-card">
                  <p className="kicker">{copy.moneyConfirmed}</p>
                  <strong>{money(summary.money?.confirmedPayment, summary.money?.currency)}</strong>
                </article>
                <article className="adm-card">
                  <p className="kicker">{copy.moneyPending}</p>
                  <strong>{money(summary.money?.pendingPayment, summary.money?.currency)}</strong>
                  <span>
                    {copy.moneyExpected}: {money(summary.money?.expected, summary.money?.currency)}
                  </span>
                </article>
              </>
            ) : null}
            <article className="adm-card">
              <p className="kicker">{copy.lowStock}</p>
              <ul className="adm-plain-list">
                {(summary.lowStock || []).length ? summary.lowStock.map((row) => <li key={`${row.sku}-${row.variantId}`}>{row.product} · {row.sku} · {row.stock}</li>) : <li>{copy.empty}</li>}
              </ul>
            </article>
            <article className="adm-card">
              <p className="kicker">{copy.outOfStock}</p>
              <ul className="adm-plain-list">
                {(summary.outOfStock || []).length ? summary.outOfStock.map((row) => <li key={`${row.sku}-${row.variantId}`}>{row.product} · {row.sku}</li>) : <li>{copy.empty}</li>}
              </ul>
            </article>
          </div>
        )
      ) : null}

      {tab === 'products' ? (
        <div className="adm-split">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <h2>{copy.tabs.products}</h2>
              {can('merch.products') ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing(emptyProduct())}>
                  {copy.create}
                </button>
              ) : null}
            </div>
            {!products ? (
              <LoadingState label={copy.loading} rows={5} />
            ) : products.length ? (
              <ul className="adm-list">
                {products.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="adm-list-btn" onClick={() => setEditing(item)}>
                      <strong>{item.title}</strong>
                      <span>
                        {item.published ? copy.publish : 'Draft'} · {money(item.basePrice, item.currency)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="adm-lead">{copy.empty}</p>
            )}
          </div>

          {editing ? (
            <form className="adm-panel adm-form mh-product-form" onSubmit={saveProduct}>
              <div className="adm-panel-head">
                <h2>{editing.id ? copy.edit : copy.create}</h2>
                {editing.id ? (
                  <a className="btn btn-ghost btn-sm" href={`/merchandising/${editing.slug}`} target="_blank" rel="noreferrer">
                    {copy.preview}
                  </a>
                ) : null}
              </div>

              <section className="mh-editor-block">
                <header className="mh-editor-head">
                  <div>
                    <h3>{copy.productTitle}</h3>
                    <p>{copy.lead}</p>
                  </div>
                  <div className="adm-form-row" style={{ margin: 0 }}>
                    <label className="adm-check">
                      <input type="checkbox" checked={Boolean(editing.published)} onChange={(e) => setEditing((prev) => ({ ...prev, published: e.target.checked }))} />
                      <span>{copy.publish}</span>
                    </label>
                    <label className="adm-check">
                      <input type="checkbox" checked={Boolean(editing.featured)} onChange={(e) => setEditing((prev) => ({ ...prev, featured: e.target.checked }))} />
                      <span>{copy.featured}</span>
                    </label>
                  </div>
                </header>
                <Field label={copy.productTitle}>
                  <input value={editing.title} onChange={(e) => setEditing((prev) => ({ ...prev, title: e.target.value, slug: prev.slug || slugify(e.target.value) }))} required />
                </Field>
                <Field label={copy.slug}>
                  <input value={editing.slug} onChange={(e) => setEditing((prev) => ({ ...prev, slug: slugify(e.target.value) }))} required />
                </Field>
                <Field label={copy.summary}>
                  <textarea value={editing.summary || ''} onChange={(e) => setEditing((prev) => ({ ...prev, summary: e.target.value }))} rows={2} />
                </Field>
                <Field label={copy.description}>
                  <textarea value={editing.description || ''} onChange={(e) => setEditing((prev) => ({ ...prev, description: e.target.value }))} rows={4} />
                </Field>
                <div className="adm-form-row">
                  <Field label={copy.kind}>
                    <select value={editing.kind} onChange={(e) => setEditing((prev) => ({ ...prev, kind: e.target.value }))}>
                      {Object.entries(copy.kinds).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={copy.category}>
                    <input value={editing.category || ''} onChange={(e) => setEditing((prev) => ({ ...prev, category: e.target.value }))} />
                  </Field>
                </div>
                <div className="adm-form-row">
                  <Field label={copy.basePrice}>
                    <input type="number" min="0" step="1" value={editing.basePrice ?? 0} onChange={(e) => setEditing((prev) => ({ ...prev, basePrice: Number(e.target.value) }))} />
                  </Field>
                  <Field label={copy.compareAt}>
                    <input type="number" min="0" step="1" value={editing.compareAtPrice ?? ''} onChange={(e) => setEditing((prev) => ({ ...prev, compareAtPrice: e.target.value === '' ? null : Number(e.target.value) }))} />
                  </Field>
                  <Field label={copy.sort}>
                    <input type="number" value={editing.sort ?? 0} onChange={(e) => setEditing((prev) => ({ ...prev, sort: Number(e.target.value) }))} />
                  </Field>
                </div>
                <Field label={copy.collection}>
                  <select
                    value={editing.collection || ''}
                    onChange={(e) => {
                      const col = (collections || []).find((item) => item.id === e.target.value)
                      setEditing((prev) => ({
                        ...prev,
                        collection: col?.id || null,
                        collectionSlug: col?.slug || '',
                        collectionTitle: col?.title || '',
                      }))
                    }}
                  >
                    <option value="">—</option>
                    {(collections || []).map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                  </select>
                </Field>
              </section>

              <MerchVariantEditor product={editing} onChange={setEditing} copy={copy} onUpload={uploadImage} progress={progress} />

              <section className="mh-editor-block">
                <header className="mh-editor-head">
                  <div>
                    <h3>{copy.sections}</h3>
                  </div>
                </header>
                {['specs', 'sizeGuide', 'care', 'delivery', 'solidarity'].map((key) => (
                  <Field key={key} label={copy[key] || key}>
                    <textarea
                      rows={3}
                      value={editing.sections?.[key] || ''}
                      onChange={(e) => setEditing((prev) => ({ ...prev, sections: { ...prev.sections, [key]: e.target.value } }))}
                    />
                  </Field>
                ))}
              </section>

              <div className="adm-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? copy.loading : copy.save}
                </button>
                {editing.id ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-ghost"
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
                      className="btn btn-ghost"
                      onClick={async () => {
                        if (!window.confirm(copy.confirmDelete)) return
                        await adminApi.deleteMerchProduct(editing.id)
                        setProducts((list) => (list || []).filter((row) => row.id !== editing.id))
                        setEditing(null)
                      }}
                    >
                      {copy.delete}
                    </button>
                  </>
                ) : null}
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {tab === 'collections' ? (
        <div className="adm-split">
          <div className="adm-panel">
            {!collections ? (
              <LoadingState label={copy.loading} rows={4} />
            ) : (
              <ul className="adm-list">
                {collections.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="adm-list-btn" onClick={() => setCollectionForm(item)}>
                      <strong>{item.title}</strong>
                      <span>{item.published ? copy.publish : 'Draft'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <form
            className="adm-panel adm-form"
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
            <Field label={copy.productTitle}>
              <input value={collectionForm.title || ''} onChange={(e) => setCollectionForm((prev) => ({ ...prev, title: e.target.value, slug: prev.slug || slugify(e.target.value) }))} required />
            </Field>
            <Field label={copy.slug}>
              <input value={collectionForm.slug || ''} onChange={(e) => setCollectionForm((prev) => ({ ...prev, slug: slugify(e.target.value) }))} required />
            </Field>
            <Field label={copy.description}>
              <textarea value={collectionForm.description || ''} onChange={(e) => setCollectionForm((prev) => ({ ...prev, description: e.target.value }))} rows={3} />
            </Field>
            <label className="adm-check">
              <input type="checkbox" checked={Boolean(collectionForm.published)} onChange={(e) => setCollectionForm((prev) => ({ ...prev, published: e.target.checked }))} />
              <span>{copy.publish}</span>
            </label>
            <div className="adm-actions">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {copy.save}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setCollectionForm({ title: '', slug: '', description: '', coverSrc: '', published: false, sort: 0 })}>
                {copy.create}
              </button>
              {collectionForm.id ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={async () => {
                    if (!window.confirm(copy.confirmDelete)) return
                    await adminApi.deleteMerchCollection(collectionForm.id)
                    setCollections((list) => (list || []).filter((row) => row.id !== collectionForm.id))
                    setCollectionForm({ title: '', slug: '', description: '', coverSrc: '', published: false, sort: 0 })
                  }}
                >
                  {copy.delete}
                </button>
              ) : null}
            </div>
          </form>
        </div>
      ) : null}

      {tab === 'inventory' ? (
        <div className="adm-panel">
          {!inventory ? (
            <LoadingState label={copy.loading} rows={5} />
          ) : (
            <>
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>{copy.productTitle}</th>
                      <th>{copy.sku}</th>
                      <th>{copy.stock}</th>
                      <th>Reserved</th>
                      <th>Available</th>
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
                  className="adm-form"
                  style={{ marginTop: '1rem' }}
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
                  <div className="adm-form-row">
                    <Field label={copy.sku}>
                      <select
                        value={adjust.productId && adjust.variantId ? `${adjust.productId}::${adjust.variantId}` : ''}
                        onChange={(e) => {
                          const [productId, variantId] = e.target.value.split('::')
                          setAdjust((prev) => ({ ...prev, productId: productId || '', variantId: variantId || '' }))
                        }}
                        required
                      >
                        <option value="">—</option>
                        {inventory.map((row) => (
                          <option key={`${row.productId}-${row.variantId}`} value={`${row.productId}::${row.variantId}`}>
                            {row.productTitle} · {row.sku} ({row.available})
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label={copy.delta}>
                      <input value={adjust.delta} onChange={(e) => setAdjust((prev) => ({ ...prev, delta: e.target.value }))} required />
                    </Field>
                  </div>
                  <Field label={copy.reason}>
                    <input value={adjust.note} onChange={(e) => setAdjust((prev) => ({ ...prev, note: e.target.value }))} />
                  </Field>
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
        <div className="adm-split">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <input value={orderQuery} onChange={(e) => setOrderQuery(e.target.value)} placeholder={copy.searchOrders} onKeyDown={(e) => e.key === 'Enter' && loadOrders()} />
              <button type="button" className="btn btn-ghost btn-sm" onClick={loadOrders}>
                Search
              </button>
              <a className="btn btn-ghost btn-sm" href="/api/admin/merch/orders.csv" target="_blank" rel="noreferrer">
                {copy.exportCsv}
              </a>
            </div>
            {!orders ? (
              <LoadingState label={copy.loading} rows={5} />
            ) : orders.length ? (
              <ul className="adm-list">
                {orders.map((item) => (
                  <li key={item.id}>
                    <button type="button" className="adm-list-btn" onClick={() => adminApi.merchOrder(item.id).then((data) => setOrder(data.item))}>
                      <strong dir="ltr">{item.reference}</strong>
                      <span>
                        {item.customer?.firstName} {item.customer?.lastName} · {copy.statuses[item.status] || item.status}
                        {item.total != null ? ` · ${money(item.total, item.currency)}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="adm-lead">{copy.empty}</p>
            )}
          </div>

          {order ? (
            <div className="adm-panel">
              <div className="adm-panel-head">
                <h2 dir="ltr">{order.reference}</h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => openWhatsApp(order)}>
                  {copy.whatsapp}
                </button>
              </div>
              <p>
                {order.customer?.firstName} {order.customer?.lastName} · {order.customer?.phone} · {order.customer?.city}
              </p>
              {order.customer?.address ? <p>{order.customer.address}</p> : null}
              <ul className="adm-plain-list">
                {(order.lines || []).map((line) => (
                  <li key={`${line.variantId}-${line.sku}`}>
                    {line.title} ×{line.quantity} · {money(line.lineTotal, order.currency)}
                  </li>
                ))}
              </ul>
              {order.total != null ? (
                <p>
                  <strong>{money(order.total, order.currency)}</strong> · {order.deliveryLabel} · {copy.payments[order.paymentStatus] || order.paymentStatus}
                </p>
              ) : null}
              <div className="adm-form-row">
                <Field label={copy.status}>
                  <select
                    value={order.status}
                    onChange={async (e) => {
                      const { item } = await adminApi.updateMerchOrder(order.id, { status: e.target.value })
                      setOrder(item)
                      loadOrders()
                    }}
                  >
                    {Object.entries(copy.statuses).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
                {can('merch.finance') ? (
                  <Field label={copy.payment}>
                    <select
                      value={order.paymentStatus}
                      onChange={async (e) => {
                        const { item } = await adminApi.updateMerchOrder(order.id, { paymentStatus: e.target.value })
                        setOrder(item)
                        loadOrders()
                      }}
                    >
                      {Object.entries(copy.payments).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
              </div>
              <Field label={copy.notes}>
                <textarea
                  rows={3}
                  value={order.notes || ''}
                  onChange={(e) => setOrder((prev) => ({ ...prev, notes: e.target.value }))}
                  onBlur={async () => {
                    const { item } = await adminApi.updateMerchOrder(order.id, { notes: order.notes || '' })
                    setOrder(item)
                  }}
                />
              </Field>
              <h3>{copy.history}</h3>
              <ul className="adm-plain-list">
                {(order.history || []).map((entry, index) => (
                  <li key={`${entry.action}-${index}`}>
                    {entry.action}: {entry.detail} · {entry.author}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === 'settings' && settings ? (
        <form
          className="adm-panel adm-form"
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
          <label className="adm-check">
            <input type="checkbox" checked={settings.storeEnabled !== false} onChange={(e) => setSettings((prev) => ({ ...prev, storeEnabled: e.target.checked }))} />
            <span>{copy.storeEnabled}</span>
          </label>
          <label className="adm-check">
            <input type="checkbox" checked={settings.orderingEnabled !== false} onChange={(e) => setSettings((prev) => ({ ...prev, orderingEnabled: e.target.checked }))} />
            <span>{copy.orderingEnabled}</span>
          </label>
          <div className="adm-form-row">
            <Field label={copy.currency}>
              <input value={settings.currency || 'MAD'} onChange={(e) => setSettings((prev) => ({ ...prev, currency: e.target.value }))} />
            </Field>
            <Field label={copy.threshold}>
              <input type="number" min="0" value={settings.lowStockThreshold ?? 5} onChange={(e) => setSettings((prev) => ({ ...prev, lowStockThreshold: Number(e.target.value) }))} />
            </Field>
          </div>
          <Field label={copy.contactPhone}>
            <input value={settings.contactPhone || ''} onChange={(e) => setSettings((prev) => ({ ...prev, contactPhone: e.target.value }))} />
          </Field>
          <Field label={copy.contactWhatsApp}>
            <input value={settings.contactWhatsApp || ''} onChange={(e) => setSettings((prev) => ({ ...prev, contactWhatsApp: e.target.value }))} />
          </Field>
          <Field label={copy.checkoutNote}>
            <textarea rows={3} value={settings.checkoutNote || ''} onChange={(e) => setSettings((prev) => ({ ...prev, checkoutNote: e.target.value }))} />
          </Field>
          <Field label={copy.confirmationMessage}>
            <textarea rows={3} value={settings.confirmationMessage || ''} onChange={(e) => setSettings((prev) => ({ ...prev, confirmationMessage: e.target.value }))} />
          </Field>
          <Field label={copy.pickupLocations}>
            <textarea
              rows={4}
              value={settings.pickupLocationsText ?? (settings.pickupLocations || []).join('\n')}
              onChange={(e) => setSettings((prev) => ({ ...prev, pickupLocationsText: e.target.value }))}
            />
          </Field>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {copy.save}
          </button>
        </form>
      ) : null}
    </section>
  )
}
