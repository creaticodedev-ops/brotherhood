import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { adminApi } from './api'
import { AdmDateField, AdmField, AdmSelect } from './FormControls'
import { BhNumber } from '../ui/BhControls'
import { bindOverlay, placeOverlay } from '../site/placeOverlay'
import { LoadingState } from './parts'

const money = (value, currency = 'MAD') => {
  const amount = Number(value) || 0
  const text = Number.isInteger(amount) ? String(amount) : amount.toFixed(2)
  return `${text} ${currency}`
}

const todayYmd = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
const METHODS = ['cash', 'transfer', 'card', 'cheque', 'cod', 'manual', 'other']
const emptyPayment = () => ({ amount: '', paidAt: todayYmd(), method: 'cash', reference: '', note: '', reason: '', idempotencyKey: crypto.randomUUID() })

const localeTag = (locale) => (locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-FR')

const formatDate = (value, locale, withTime = false) => {
  if (!value) return '—'
  const date = value instanceof Date || String(value).includes('T') ? new Date(value) : new Date(`${value}T12:00:00`)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat(localeTag(locale), withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }).format(date)
}

const fill = (template, values = {}) => String(template || '').replace(/\{(\w+)\}/g, (_, key) => (values[key] ?? ''))

const paymentError = (error, copy) => {
  const message = copy.payErrors?.[error?.message] || error?.message
  return message && message !== error?.message ? Object.assign(new Error(message), error, { message }) : error
}

const historyDetail = (entry, copy, currency) => {
  const detail = String(entry?.detail || '')
  const labels = copy.historyDetails || {}
  const created = detail.match(/^created\|([^|]*)\|(.+)$/) || detail.match(/^From (.+) · planned (.+)$/)
  if (entry?.action === 'created' && created) return fill(labels.created, { ip: created[1], date: created[2] })
  const recorded = detail.match(/^payment\|([^|]+)\|(.+)$/) || detail.match(/^Recorded ([^·]+) · remaining (.+)$/)
  if (entry?.action === 'payment' && recorded) return fill(labels.payment, { amount: money(recorded[1], currency), remaining: money(recorded[2], currency) })
  const reversed = detail.match(/^payment-reversal\|([^|]+)\|(.+)$/) || detail.match(/^Reversed ([^·]+) · (.+)$/)
  if (entry?.action === 'payment-reversal' && reversed) return fill(labels.reversal, { amount: money(reversed[1], currency), reason: reversed[2] })
  const corrected = detail.match(/^payment-correction\|([^|]+)\|([^|]+)\|(.+)$/) || detail.match(/^Corrected ([^→]+) → ([^·]+) · (.+)$/)
  if (entry?.action === 'payment-correction' && corrected) {
    return fill(labels.correction, { from: money(corrected[1], currency), to: money(corrected[2], currency), reason: corrected[3] })
  }
  return detail
}

const SIZE = /^(xxs|xs|s|m|l|xl|xxl|2xl|3xl|4xl|5xl|\d{2,3})$/i

const lineVariant = (line, copy) => {
  const entries = Object.entries(line.attributes || {})
  if (!entries.length) return '—'
  return entries
    .map(([key, value]) => {
      const label = SIZE.test(String(value)) ? copy.size : /couleur|color|لون/i.test(key) ? copy.color : key
      return `${label} ${String(value).toUpperCase()}`
    })
    .join(' · ')
}

const customerName = (order) => `${order.customer?.firstName || ''} ${order.customer?.lastName || ''}`.trim() || '—'

const whatsappLink = (order, copy) => {
  const phone = String(order.customer?.phone || '').replace(/\D/g, '')
  const lines = (order.lines || []).map((line) => `• ${line.title} ×${line.quantity}`).join('\n')
  const message = encodeURIComponent(
    `Brotherhood — ${order.reference}\n${customerName(order)}\n${order.customer?.phone || ''}\n${copy.statuses[order.status] || order.status}\n${order.plannedPaymentDate ? `${copy.plannedPayment}: ${order.plannedPaymentDate}\n` : ''}${lines}\nTotal: ${money(order.total, order.currency)}`,
  )
  return `https://wa.me/${phone}?text=${message}`
}

const emptyFilters = { q: '', status: '', paymentStatus: '', paymentWindow: '', plannedPaymentDate: '' }

export const MerchOrders = ({ copy, locale, can, initialOrderId, onError }) => {
  const [filters, setFilters] = useState(emptyFilters)
  const [orders, setOrders] = useState(null)
  const [order, setOrder] = useState(null)
  const [notes, setNotes] = useState('')
  const [savingNotes, setSavingNotes] = useState(false)
  const [payForm, setPayForm] = useState(emptyPayment)
  const [payBusy, setPayBusy] = useState(false)
  const [editingPayment, setEditingPayment] = useState(null)
  const [reversingPayment, setReversingPayment] = useState(null)
  const [reverseReason, setReverseReason] = useState('')

  const params = useMemo(
    () => ({
      q: filters.q.trim(),
      status: filters.status,
      paymentStatus: filters.paymentStatus,
      paymentWindow: filters.paymentWindow,
      plannedPaymentDate: filters.plannedPaymentDate,
    }),
    [filters],
  )

  const loadOrders = () =>
    adminApi
      .merchOrders(params)
      .then((data) => setOrders(data.items || []))
      .catch(onError)

  useEffect(() => {
    const timer = setTimeout(loadOrders, filters.q ? 180 : 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params])

  useEffect(() => {
    if (!initialOrderId) return
    adminApi
      .merchOrder(initialOrderId)
      .then((data) => {
        setOrder(data.item)
        setNotes(data.item?.notes || '')
        setPayForm(emptyPayment())
        setEditingPayment(null)
        setReversingPayment(null)
        setReverseReason('')
      })
      .catch(() => {})
  }, [initialOrderId])

  const openOrder = (id) => {
    adminApi
      .merchOrder(id)
      .then((data) => {
        setOrder(data.item)
        setNotes(data.item?.notes || '')
        setPayForm(emptyPayment())
        setEditingPayment(null)
        setReversingPayment(null)
        setReverseReason('')
      })
      .catch(onError)
  }

  const patchOrder = async (body) => {
    const { item } = await adminApi.updateMerchOrder(order.id, body)
    setOrder(item)
    setNotes(item.notes || '')
    loadOrders()
  }

  const active = Object.values(filters).some(Boolean)
  const finance = can('merch.finance') || can('*')

  return (
    <div className="mh-orders">
      <div className="mh-orders-toolbar">
        <input
          className="desk-search"
          value={filters.q}
          onChange={(event) => setFilters((prev) => ({ ...prev, q: event.target.value }))}
          placeholder={copy.searchOrders}
          aria-label={copy.searchOrders}
        />
        <AdmSelect
          value={filters.status}
          placeholder={copy.allStatuses}
          ariaLabel={copy.status}
          options={Object.entries(copy.statuses).map(([value, label]) => ({ value, label }))}
          onChange={(status) => setFilters((prev) => ({ ...prev, status }))}
        />
        <AdmSelect
          value={filters.paymentStatus}
          placeholder={copy.allPayments}
          ariaLabel={copy.payment}
          options={Object.entries(copy.payments).map(([value, label]) => ({ value, label }))}
          onChange={(paymentStatus) => setFilters((prev) => ({ ...prev, paymentStatus }))}
        />
        <AdmDateField
          value={filters.plannedPaymentDate}
          locale={locale}
          label={copy.plannedPayment}
          ariaLabel={copy.plannedPayment}
          onChange={(plannedPaymentDate) => setFilters((prev) => ({ ...prev, plannedPaymentDate, paymentWindow: '' }))}
        />
        <div className="mh-window" role="group" aria-label={copy.unpaidOnly}>
          {[
            ['today', copy.paymentToday],
            ['upcoming', copy.paymentUpcoming],
            ['overdue', copy.paymentOverdue],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={filters.paymentWindow === value ? 'is-on' : undefined}
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  paymentWindow: prev.paymentWindow === value ? '' : value,
                  plannedPaymentDate: '',
                }))
              }
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mh-orders-actions">
          <button type="button" className="btn btn-ghost btn-sm" disabled={!active} onClick={() => setFilters(emptyFilters)}>
            {copy.resetFilters}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => adminApi.exportMerchOrders(params).catch(onError)}>
            {copy.exportCsv}
          </button>
        </div>
      </div>

      {!orders ? (
        <LoadingState label={copy.loading} rows={6} />
      ) : orders.length ? (
        <div className="mh-table-wrap">
          <table className="mh-table">
            <thead>
              <tr>
                <th>{copy.reference}</th>
                <th>{copy.customer}</th>
                <th>{copy.phone}</th>
                <th>{copy.products}</th>
                <th>{copy.sizeColor}</th>
                <th>{copy.quantity}</th>
                {finance ? <th className="is-money">{copy.total}</th> : null}
                {finance ? <th className="is-money">{copy.collected}</th> : null}
                {finance ? <th className="is-money">{copy.remaining}</th> : null}
                <th className="is-date">{copy.createdAt}</th>
                <th className="is-date">{copy.plannedPayment}</th>
                <th className="is-pay">{copy.payment}</th>
                <th>{copy.status}</th>
                <th className="is-actions">
                  <span className="sr-only">{copy.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {orders.map((item) => {
                const lines = item.lines || []
                const qty = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0)
                return (
                  <tr key={item.id} className={order?.id === item.id ? 'is-on' : undefined} onClick={() => openOrder(item.id)}>
                    <td className="is-nowrap" data-label={copy.reference} dir="ltr">
                      <strong>{item.reference}</strong>
                    </td>
                    <td data-label={copy.customer}>{customerName(item)}</td>
                    <td className="is-nowrap" data-label={copy.phone} dir="ltr">
                      {item.customer?.phone || '—'}
                    </td>
                    <td className="is-product" data-label={copy.products}>
                      <span className="mh-line-stack">
                        {lines.map((line) => (
                          <span key={`${line.variantId}-${line.sku}`}>
                            {line.image ? <img src={line.image} alt="" /> : <i />}
                            {line.title}
                          </span>
                        ))}
                      </span>
                    </td>
                    <td data-label={copy.sizeColor}>{lines.map((line) => lineVariant(line, copy)).join(' · ') || '—'}</td>
                    <td data-label={copy.quantity}>{qty}</td>
                    {finance ? (
                      <td className="is-nowrap is-money" data-label={copy.total} dir="ltr">
                        {money(item.total, item.currency)}
                      </td>
                    ) : null}
                    {finance ? (
                      <td className="is-nowrap is-money" data-label={copy.collected} dir="ltr">
                        {money(item.collected, item.currency)}
                      </td>
                    ) : null}
                    {finance ? (
                      <td className="is-nowrap is-money" data-label={copy.remaining} dir="ltr">
                        {money(item.remaining, item.currency)}
                      </td>
                    ) : null}
                    <td className="is-nowrap is-date" data-label={copy.createdAt}>{formatDate(item.createdAt, locale)}</td>
                    <td className="is-nowrap is-date" data-label={copy.plannedPayment}>{formatDate(item.plannedPaymentDate, locale)}</td>
                    <td className="is-pay" data-label={copy.payment}>
                      <span className={`mh-status is-${item.paymentStatus}`}>{copy.payments[item.paymentStatus] || item.paymentStatus}</span>
                      {item.paymentOverdue ? <span className="mh-status is-overdue">{copy.overdueBalance}</span> : null}
                    </td>
                    <td data-label={copy.status}>
                      <span className={`mh-status is-${item.status}`}>{copy.statuses[item.status] || item.status}</span>
                    </td>
                    <td className="is-actions" data-label={copy.actions} onClick={(event) => event.stopPropagation()}>
                      <RowMenu
                        copy={copy}
                        onOpen={() => openOrder(item.id)}
                        whatsapp={whatsappLink(item, copy)}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="desk-empty mh-empty-cta">
          <p>{active ? copy.emptyFiltered : copy.emptyOrders}</p>
          {active ? (
            <button type="button" className="btn btn-ghost" onClick={() => setFilters(emptyFilters)}>
              {copy.resetFilters}
            </button>
          ) : null}
        </div>
      )}

      {order
        ? createPortal(
            <div className="mh-order-layer" role="presentation">
              <button type="button" className="mh-order-scrim" aria-label={copy.close} onClick={() => setOrder(null)} />
              <aside className="mh-order-panel" role="dialog" aria-modal="true" aria-labelledby="mh-order-title">
                <header className="mh-order-head">
                  <div>
                    <p className="kicker">{copy.tabs.orders}</p>
                    <h2 id="mh-order-title" dir="ltr">
                      {order.reference}
                    </h2>
                  </div>
                  <div className="mh-order-head-actions">
                    <a className="btn btn-sm" href={whatsappLink(order, copy)} target="_blank" rel="noreferrer">
                      {copy.whatsapp}
                    </a>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOrder(null)}>
                      {copy.close}
                    </button>
                  </div>
                </header>

                <div className="mh-order-body">
                  <section className="mh-order-block">
                    <h3>{copy.customer}</h3>
                    <dl className="mh-dl">
                      <div>
                        <dt>{copy.customer}</dt>
                        <dd>{customerName(order)}</dd>
                      </div>
                      <div>
                        <dt>{copy.phone}</dt>
                        <dd dir="ltr">{order.customer?.phone || '—'}</dd>
                      </div>
                      {order.customer?.city ? (
                        <div>
                          <dt>{copy.city}</dt>
                          <dd>{order.customer.city}</dd>
                        </div>
                      ) : null}
                      <div>
                        <dt>{copy.createdAt}</dt>
                        <dd>{formatDate(order.createdAt, locale, true)}</dd>
                      </div>
                    </dl>
                  </section>

                  <section className="mh-order-block">
                    <h3>{copy.products}</h3>
                    <ul className="mh-order-lines">
                      {(order.lines || []).map((line) => (
                        <li key={`${line.variantId}-${line.sku}`}>
                          {line.image ? <img src={line.image} alt="" /> : <span className="mh-order-thumb" />}
                          <div>
                            <strong>{line.title}</strong>
                            <span>{lineVariant(line, copy)}</span>
                            <span>
                              {copy.quantity} {line.quantity}
                              {line.sku ? ` · ${line.sku}` : ''}
                            </span>
                          </div>
                          {finance ? <em dir="ltr">{money(line.lineTotal, order.currency)}</em> : null}
                        </li>
                      ))}
                    </ul>
                  </section>

                  <section className="mh-order-block">
                    <h3>{copy.financial}</h3>
                    <dl className="mh-dl">
                      {finance ? (
                        <>
                          <div>
                            <dt>{copy.subtotal}</dt>
                            <dd dir="ltr">{money(order.subtotal ?? order.total, order.currency)}</dd>
                          </div>
                          <div>
                            <dt>{copy.orderTotal}</dt>
                            <dd dir="ltr">{money(order.total, order.currency)}</dd>
                          </div>
                          <div>
                            <dt>{copy.collected}</dt>
                            <dd dir="ltr">{money(order.collected, order.currency)}</dd>
                          </div>
                          <div>
                            <dt>{copy.remaining}</dt>
                            <dd dir="ltr">{money(order.remaining, order.currency)}</dd>
                          </div>
                        </>
                      ) : null}
                      <div>
                        <dt>{copy.plannedPayment}</dt>
                        <dd>{formatDate(order.plannedPaymentDate, locale)}</dd>
                      </div>
                      <div>
                        <dt>{copy.payment}</dt>
                        <dd>
                          <span className={`mh-status is-${order.paymentStatus}`}>{copy.payments[order.paymentStatus] || order.paymentStatus}</span>
                          {order.paymentOverdue ? <span className="mh-status is-overdue">{copy.overdueBalance}</span> : null}
                        </dd>
                      </div>
                    </dl>
                    <p className="mh-order-hint">{copy.paymentIndependent}</p>
                  </section>

                  <section className="mh-order-block">
                    <h3>{copy.controls}</h3>
                    <div className="mh-order-controls">
                      <label>
                        <span>{copy.status}</span>
                        <AdmSelect
                          value={order.status}
                          clearable={false}
                          options={Object.entries(copy.statuses).map(([value, label]) => ({ value, label }))}
                          onChange={(value) => patchOrder({ status: value }).catch(onError)}
                        />
                      </label>
                    </div>
                  </section>

                  {finance ? (
                    <section className="mh-order-block">
                      <h3>{copy.paymentHistory}</h3>
                      {(order.payments || []).length ? (
                        <div className="mh-pay-list">
                          {(order.payments || []).map((payment) => (
                            <article key={payment.id} className={`mh-pay-row${payment.status === 'reversed' ? ' is-reversed' : ''}`}>
                              <strong dir="ltr">{money(payment.amount, order.currency)}</strong>
                              <span>
                                {formatDate(payment.paidAt, locale)} · {copy.methods[payment.method] || payment.method}
                                {payment.reference ? ` · ${payment.reference}` : ''}
                              </span>
                              {payment.note ? <span>{payment.note}</span> : null}
                              <span>
                                {payment.recordedBy}
                                {payment.status === 'reversed' ? ` · ${payment.reversalReason}` : ''}
                              </span>
                              {payment.status === 'confirmed' ? (
                                <div className="mh-pay-actions">
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                      setEditingPayment(payment.id)
                                      setReversingPayment(null)
                                      setPayForm({
                                        amount: String(payment.amount),
                                        paidAt: payment.paidAt || todayYmd(),
                                        method: METHODS.includes(payment.method) ? payment.method : 'other',
                                        reference: payment.reference || '',
                                        note: payment.note || '',
                                        reason: '',
                                        idempotencyKey: crypto.randomUUID(),
                                      })
                                    }}
                                  >
                                    {copy.correctPayment}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => {
                                      setReversingPayment(payment.id)
                                      setEditingPayment(null)
                                      setReverseReason('')
                                    }}
                                  >
                                    {copy.reversePayment}
                                  </button>
                                </div>
                              ) : null}
                              {reversingPayment === payment.id ? (
                                <form
                                  className="mh-pay-form"
                                  onSubmit={async (event) => {
                                    event.preventDefault()
                                    if (reverseReason.trim().length < 3) return
                                    try {
                                      const { item } = await adminApi.reverseMerchPayment(order.id, payment.id, { reason: reverseReason.trim() })
                                      setOrder(item)
                                      setReversingPayment(null)
                                      setReverseReason('')
                                      loadOrders()
                                    } catch (error) {
                                      onError(paymentError(error, copy))
                                    }
                                  }}
                                >
                                  <AdmField label={copy.reversalReason}>
                                    <input value={reverseReason} onChange={(event) => setReverseReason(event.target.value)} required minLength={3} />
                                  </AdmField>
                                  <button type="submit" className="btn btn-sm">
                                    {copy.reversePayment}
                                  </button>
                                </form>
                              ) : null}
                            </article>
                          ))}
                        </div>
                      ) : (
                        <p className="adm-muted">{copy.noPayments}</p>
                      )}

                      {order.status !== 'cancelled' && (Number(order.remaining) > 0 || editingPayment) ? (
                        <form
                          className="mh-pay-form"
                          onSubmit={async (event) => {
                            event.preventDefault()
                            if (payBusy) return
                            setPayBusy(true)
                            try {
                              const body = {
                                amount: payForm.amount,
                                paidAt: payForm.paidAt,
                                method: payForm.method,
                                reference: payForm.reference,
                                note: payForm.note,
                                idempotencyKey: payForm.idempotencyKey,
                              }
                              const { item } = editingPayment
                                ? await adminApi.correctMerchPayment(order.id, editingPayment, { ...body, reason: payForm.reason })
                                : await adminApi.recordMerchPayment(order.id, body)
                              setOrder(item)
                              setPayForm(emptyPayment())
                              setEditingPayment(null)
                              loadOrders()
                            } catch (error) {
                              onError(paymentError(error, copy))
                            } finally {
                              setPayBusy(false)
                            }
                          }}
                        >
                          <h3>{editingPayment ? copy.correctPayment : copy.recordPayment}</h3>
                          <AdmField label={copy.amountReceived}>
                            <BhNumber value={payForm.amount} onChange={(amount) => setPayForm((prev) => ({ ...prev, amount }))} ariaLabel={copy.amountReceived} />
                          </AdmField>
                          <AdmField label={copy.paymentDate}>
                            <AdmDateField value={payForm.paidAt} locale={locale} label={copy.paymentDate} ariaLabel={copy.paymentDate} onChange={(paidAt) => setPayForm((prev) => ({ ...prev, paidAt }))} />
                          </AdmField>
                          <AdmField label={copy.paymentMethod}>
                            <AdmSelect
                              value={payForm.method}
                              clearable={false}
                              options={METHODS.map((method) => ({ value: method, label: copy.methods[method] }))}
                              onChange={(method) => setPayForm((prev) => ({ ...prev, method }))}
                            />
                          </AdmField>
                          <AdmField label={copy.paymentRef}>
                            <input value={payForm.reference} onChange={(event) => setPayForm((prev) => ({ ...prev, reference: event.target.value }))} />
                          </AdmField>
                          <AdmField label={copy.paymentNote}>
                            <textarea rows={2} value={payForm.note} onChange={(event) => setPayForm((prev) => ({ ...prev, note: event.target.value }))} />
                          </AdmField>
                          {editingPayment ? (
                            <AdmField label={copy.reversalReason}>
                              <input value={payForm.reason} onChange={(event) => setPayForm((prev) => ({ ...prev, reason: event.target.value }))} required minLength={3} />
                            </AdmField>
                          ) : null}
                          <div className="mh-pay-actions">
                            <button type="submit" className="btn btn-sm" disabled={payBusy}>
                              {payBusy ? copy.saving : editingPayment ? copy.correctPayment : copy.recordPayment}
                            </button>
                            {editingPayment ? (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => {
                                  setEditingPayment(null)
                                  setPayForm(emptyPayment())
                                }}
                              >
                                {copy.close}
                              </button>
                            ) : null}
                          </div>
                        </form>
                      ) : null}
                    </section>
                  ) : null}

                  <section className="mh-order-block">
                    <h3>{copy.notes}</h3>
                    <textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={savingNotes || notes === (order.notes || '')}
                      onClick={async () => {
                        setSavingNotes(true)
                        try {
                          await patchOrder({ notes })
                        } catch (error) {
                          onError(error)
                        } finally {
                          setSavingNotes(false)
                        }
                      }}
                    >
                      {savingNotes ? copy.saving : copy.saveNotes}
                    </button>
                  </section>

                  <section className="mh-order-block">
                    <h3>{copy.history}</h3>
                    {(order.history || []).length ? (
                      <ol className="mh-timeline">
                        {[...(order.history || [])].reverse().map((entry, index) => (
                          <li key={`${entry.createdAt}-${index}`}>
                            <strong>{copy.historyActions?.[entry.action] || entry.action}</strong>
                            <span>{historyDetail(entry, copy, order.currency)}</span>
                            <time>{formatDate(entry.createdAt, locale, true)}</time>
                            {entry.author ? <em>{entry.author}</em> : null}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="adm-muted">{copy.noHistory}</p>
                    )}
                  </section>
                </div>
              </aside>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

const RowMenu = ({ copy, onOpen, whatsapp }) => {
  const [open, setOpen] = useState(false)
  const [style, setStyle] = useState(null)
  const root = useRef(null)
  const menu = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const reposition = () => setStyle(placeOverlay(root.current, menu.current, { matchWidth: false }))
    const unbind = bindOverlay(reposition)
    const onDoc = (event) => {
      if (root.current?.contains(event.target) || menu.current?.contains(event.target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => {
      unbind()
      document.removeEventListener('mousedown', onDoc)
    }
  }, [open])

  return (
    <div className="mh-row-menu" ref={root}>
      <button type="button" className="btn btn-ghost btn-sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {copy.actions}
      </button>
      {open
        ? createPortal(
            <div ref={menu} className="adm-select-menu is-portal mh-row-menu-list" role="menu" style={{ ...(style || {}), width: '11rem' }}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  onOpen()
                }}
              >
                {copy.openOrder}
              </button>
              <a role="menuitem" href={whatsapp} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
                {copy.whatsapp}
              </a>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
