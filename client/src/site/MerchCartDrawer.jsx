import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { submitMerchOrder } from './merchApi'
import { cartCount, cartSubtotal, clearCart, removeFromCart, setCartQuantity, useMerchCart } from './merchCart'
import { formatShopPrice, isMoroccanPhone, isPlannedDate, toMoroccanE164, variantCaption } from './merchDisplay'
import { MERCH_WIDTHS } from './merchImage.js'
import { MerchImage } from './MerchPicture.jsx'
import { MerchDateField } from './MerchDateField'
import { A, useCopy } from './ui'

const blank = {
  firstName: '',
  lastName: '',
  phone: '',
  plannedPaymentDate: '',
  website: '',
}

const FieldError = ({ id, children }) =>
  children ? (
    <span id={id} className="bh-merch-field-error" role="alert">
      {children}
    </span>
  ) : null

export const MerchCartDrawer = ({ open, onClose, settings }) => {
  const { pack, locale } = useCopy()
  const copy = pack.merch
  const cart = useMerchCart()
  const titleId = useId()
  const panelRef = useRef(null)
  const [step, setStep] = useState('cart')
  const [form, setForm] = useState(blank)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fields, setFields] = useState({})
  const [order, setOrder] = useState(null)
  const [idempotencyKey, setIdempotencyKey] = useState('')

  const subtotal = cartSubtotal(cart)
  const itemCount = cart.items.length
  const lines = useMemo(() => cart.items, [cart.items])

  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    panelRef.current?.querySelector('button, [href], input, select, textarea')?.focus?.()
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [open, onClose])

  useEffect(() => {
    if (!open) return
    setError('')
    setFields({})
    setStep((current) => (!itemCount && current !== 'confirm' ? 'cart' : current))
  }, [open, itemCount])

  useEffect(() => {
    if (!Object.keys(fields).length) return undefined
    const node = panelRef.current?.querySelector('[aria-invalid="true"]')
    if (!(node instanceof HTMLElement)) return undefined
    node.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    node.focus({ preventScroll: true })
    return undefined
  }, [fields])

  const patch = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setFields((prev) => (prev[key] ? { ...prev, [key]: '' } : prev))
  }

  const startCheckout = () => {
    if (!cart.items.length) return
    setIdempotencyKey(`bh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)
    setStep('checkout')
  }

  const validate = () => {
    const next = {}
    if (form.firstName.trim().length < 2) next.firstName = copy.firstNameInvalid
    if (form.lastName.trim().length < 2) next.lastName = copy.lastNameInvalid
    if (!isMoroccanPhone(form.phone) && !isMoroccanPhone(toMoroccanE164(form.phone))) next.phone = copy.phoneInvalid
    if (!isPlannedDate(form.plannedPaymentDate)) next.plannedPaymentDate = copy.dateInvalid
    setFields(next)
    return !Object.keys(next).length
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy || form.website) return
    if (!validate()) {
      setError(copy.formInvalid)
      return
    }
    setBusy(true)
    setError('')
    try {
      const data = await submitMerchOrder({
        firstName: form.firstName,
        lastName: form.lastName,
        phone: toMoroccanE164(form.phone) || form.phone,
        plannedPaymentDate: form.plannedPaymentDate,
        website: form.website,
        idempotencyKey,
        items: cart.items.map((item) => ({
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity,
        })),
      })
      setOrder(data.order)
      clearCart()
      setStep('confirm')
    } catch (err) {
      const mapped = {}
      if (err.fields?.firstName) mapped.firstName = copy.firstNameInvalid
      if (err.fields?.lastName) mapped.lastName = copy.lastNameInvalid
      if (err.fields?.phone) mapped.phone = copy.phoneInvalid
      if (err.fields?.plannedPaymentDate) mapped.plannedPaymentDate = copy.dateInvalid
      setFields(mapped)
      setError(err.status === 409 ? copy.stockError : copy.orderError)
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div className={`bh-merch bh-merch-drawer-root${open ? ' is-open' : ''}${step === 'checkout' ? ' is-checkout' : ''}`} inert={!open || undefined}>
      <div className="bh-merch-drawer-scrim" onClick={onClose} aria-hidden="true" />
      <aside ref={panelRef} className="bh-merch-drawer" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="bh-merch-drawer-head">
          <div>
            <h2 id={titleId}>{step === 'confirm' ? copy.confirmTitle : step === 'checkout' ? copy.checkoutTitle : copy.cartTitle}</h2>
            {step === 'cart' ? (
              <p className="bh-merch-stock">
                {cartCount(cart)} {copy.items}
              </p>
            ) : null}
            {step === 'checkout' ? <p className="bh-merch-stock">{copy.checkoutLead}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={copy.closeCart}>
            ×
          </button>
        </header>

        <div className="bh-merch-drawer-body">
          {step === 'confirm' && order ? (
            <div className="bh-merch-confirm">
              <span className="bh-merch-confirm-mark" aria-hidden="true">
                ✓
              </span>
              <p>{settings?.confirmationMessage || copy.confirmLead}</p>
              <p className="bh-merch-label">{copy.confirmRef}</p>
              <code dir="ltr">{order.reference}</code>
              <p>
                {copy.confirmTotal}: {formatShopPrice(order.total, locale)}
              </p>
              {order.plannedPaymentDate ? (
                <p className="bh-merch-stock">
                  {copy.plannedPayment}: <span dir="ltr">{order.plannedPaymentDate}</span>
                </p>
              ) : null}
              <button type="button" className="bh-merch-order" onClick={onClose}>
                {copy.continueShopping}
              </button>
            </div>
          ) : null}

          {step !== 'confirm'
            ? lines.length
              ? (
                <div className={step === 'checkout' ? 'bh-merch-checkout-summary' : undefined}>
                  {lines.map((item) => (
                    <article key={`${item.productId}-${item.variantId}`} className="bh-merch-line">
                      {item.image ? <MerchImage src={item.image} alt="" widths={MERCH_WIDTHS.thumb} sizes="72px" width={72} height={72} lazy /> : <div />}
                      <div className="bh-merch-line-meta">
                        <strong>{item.title}</strong>
                        {variantCaption(item.attributes) ? <small>{variantCaption(item.attributes)}</small> : null}
                        <strong>{formatShopPrice(item.unitPrice * item.quantity, locale)}</strong>
                        {step === 'cart' ? (
                          <>
                            <div className="bh-merch-qty" role="group" aria-label={copy.quantity}>
                              <button type="button" aria-label={copy.decrease} onClick={() => setCartQuantity(item.productId, item.variantId, item.quantity - 1)}>
                                −
                              </button>
                              <span className="bh-merch-qty-value">{item.quantity}</span>
                              <button type="button" aria-label={copy.increase} onClick={() => setCartQuantity(item.productId, item.variantId, item.quantity + 1)}>
                                +
                              </button>
                            </div>
                            <button type="button" className="bh-merch-guide" onClick={() => removeFromCart(item.productId, item.variantId)}>
                              {copy.remove}
                            </button>
                          </>
                        ) : (
                          <small>
                            {copy.quantity}: {item.quantity}
                          </small>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )
              : step === 'cart'
                ? <p className="bh-merch-empty">{copy.cartEmpty}</p>
                : null
            : null}

          {step === 'checkout' ? (
            <form id="bh-merch-checkout" className="bh-merch-checkout" onSubmit={submit} noValidate>
              <input tabIndex={-1} autoComplete="off" aria-hidden="true" className="bh-merch-hp" value={form.website} onChange={(e) => patch('website', e.target.value)} />
              <div className="bh-merch-checkout-names">
                <label>
                  {copy.firstName}
                  <input
                    value={form.firstName}
                    onChange={(e) => patch('firstName', e.target.value)}
                    autoComplete="given-name"
                    required
                    aria-invalid={Boolean(fields.firstName)}
                    aria-describedby={fields.firstName ? 'bh-err-first' : undefined}
                  />
                  <FieldError id="bh-err-first">{fields.firstName}</FieldError>
                </label>
                <label>
                  {copy.lastName}
                  <input
                    value={form.lastName}
                    onChange={(e) => patch('lastName', e.target.value)}
                    autoComplete="family-name"
                    required
                    aria-invalid={Boolean(fields.lastName)}
                    aria-describedby={fields.lastName ? 'bh-err-last' : undefined}
                  />
                  <FieldError id="bh-err-last">{fields.lastName}</FieldError>
                </label>
              </div>
              <label>
                {copy.phone}
                <span className={`bh-merch-phone${fields.phone ? ' is-invalid' : ''}`}>
                  <span aria-hidden="true">+212</span>
                  <input
                    value={form.phone.replace(/^\+?212/, '').replace(/^0/, '')}
                    onChange={(e) => patch('phone', e.target.value)}
                    autoComplete="tel-national"
                    inputMode="tel"
                    placeholder="6 12 34 56 78"
                    required
                    aria-invalid={Boolean(fields.phone)}
                    aria-describedby={fields.phone ? 'bh-err-phone' : 'bh-phone-hint'}
                  />
                </span>
                <small id="bh-phone-hint">{copy.phoneHint}</small>
                <FieldError id="bh-err-phone">{fields.phone}</FieldError>
              </label>
              <label>
                {copy.plannedPayment}
                <MerchDateField
                  value={form.plannedPaymentDate}
                  onChange={(value) => patch('plannedPaymentDate', value)}
                  locale={locale}
                  invalid={Boolean(fields.plannedPaymentDate)}
                  describedBy={fields.plannedPaymentDate ? 'bh-err-date' : undefined}
                  label={copy.plannedPaymentPick}
                />
                <small>{copy.plannedPaymentHint}</small>
                <FieldError id="bh-err-date">{fields.plannedPaymentDate}</FieldError>
              </label>
              {settings?.checkoutNote ? <p className="bh-merch-stock">{settings.checkoutNote}</p> : null}
              {error ? (
                <p className="bh-merch-stock is-out" role="alert">
                  {error}
                </p>
              ) : null}
            </form>
          ) : null}
        </div>

        {step !== 'confirm' ? (
          <footer className="bh-merch-drawer-foot">
            <div className="bh-merch-total-row">
              <span>{copy.total}</span>
              <strong key={subtotal} className="bh-merch-total-value">
                {formatShopPrice(subtotal, locale)}
              </strong>
            </div>
            {step === 'cart' ? (
              <>
                <button key="start-checkout" type="button" className="bh-merch-order" disabled={!lines.length || settings?.orderingEnabled === false} onClick={startCheckout}>
                  {settings?.orderingEnabled === false ? copy.orderingClosed : copy.checkout}
                </button>
                <A href="/merchandising" onClick={onClose} className="bh-merch-share">
                  {copy.continueShopping}
                </A>
              </>
            ) : (
              <>
                <button key="place-order" type="submit" form="bh-merch-checkout" className="bh-merch-order" disabled={busy || !lines.length}>
                  {busy ? copy.placing : copy.placeOrder}
                </button>
                <button type="button" className="bh-merch-share" onClick={() => setStep('cart')}>
                  {copy.backToCart}
                </button>
              </>
            )}
          </footer>
        ) : null}
      </aside>
    </div>,
    document.body,
  )
}
