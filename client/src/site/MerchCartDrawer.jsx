import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { attributeLabel, formatMad, submitMerchOrder } from './merchApi'
import { cartCount, cartSubtotal, clearCart, removeFromCart, setCartQuantity, useMerchCart } from './merchCart'
import { A, useCopy } from './ui'

const blank = {
  firstName: '',
  lastName: '',
  phone: '',
  city: '',
  address: '',
  notes: '',
  deliveryMethod: '',
  paymentMethod: '',
  website: '',
}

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

  const deliveryMethods = useMemo(() => settings?.deliveryMethods || [], [settings?.deliveryMethods])
  const paymentMethods = useMemo(() => settings?.paymentMethods || [], [settings?.paymentMethods])
  const currency = settings?.currency || 'MAD'
  const delivery = deliveryMethods.find((item) => item.id === form.deliveryMethod) || deliveryMethods[0]
  const deliveryFee = Number(delivery?.fee) || 0
  const subtotal = cartSubtotal(cart)
  const total = Math.round((subtotal + (step === 'checkout' || step === 'confirm' ? deliveryFee : 0)) * 100) / 100
  const itemCount = cart.items.length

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
    if (!deliveryMethods.length) return
    const fallbackDelivery = deliveryMethods[0].id
    const fallbackPayment = paymentMethods[0]?.id || 'cod'
    setForm((prev) => {
      const deliveryMethod = prev.deliveryMethod || fallbackDelivery
      const paymentMethod = prev.paymentMethod || fallbackPayment
      if (deliveryMethod === prev.deliveryMethod && paymentMethod === prev.paymentMethod) return prev
      return { ...prev, deliveryMethod, paymentMethod }
    })
  }, [deliveryMethods, paymentMethods])

  const patch = (key, value) => setForm((prev) => ({ ...prev, [key]: value }))

  const startCheckout = () => {
    if (!cart.items.length) return
    setIdempotencyKey(`bh-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)
    setStep('checkout')
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy || form.website) return
    setBusy(true)
    setError('')
    setFields({})
    try {
      const data = await submitMerchOrder({
        ...form,
        deliveryMethod: form.deliveryMethod || delivery?.id,
        paymentMethod: form.paymentMethod || paymentMethods[0]?.id || 'cod',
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
      setError(err.message || copy.orderError)
      setFields(err.fields || {})
    } finally {
      setBusy(false)
    }
  }

  const lines = useMemo(() => cart.items, [cart.items])

  return (
    <div className={`bh-merch-drawer-root${open ? ' is-open' : ''}`} inert={!open || undefined}>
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
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={copy.closeCart}>
            ×
          </button>
        </header>

        <div className="bh-merch-drawer-body">
          {step === 'confirm' && order ? (
            <div className="bh-merch-confirm">
              <p>{settings?.confirmationMessage || copy.confirmLead}</p>
              <code dir="ltr">{order.reference}</code>
              <p>
                {copy.confirmTotal}: {formatMad(order.total, order.currency || currency, locale)}
              </p>
              <button type="button" className="bh-merch-order" onClick={onClose}>
                {copy.continueShopping}
              </button>
            </div>
          ) : null}

          {step === 'cart' ? (
            lines.length ? (
              lines.map((item) => (
                <article key={`${item.productId}-${item.variantId}`} className="bh-merch-line">
                  {item.image ? <img src={item.image} alt="" loading="lazy" /> : <div />}
                  <div className="bh-merch-line-meta">
                    <strong>{item.title}</strong>
                    {attributeLabel(item.attributes) ? <small>{attributeLabel(item.attributes)}</small> : null}
                    <strong>{formatMad(item.unitPrice * item.quantity, item.currency || currency, locale)}</strong>
                    <div className="bh-merch-qty" role="group" aria-label={copy.quantity}>
                      <button type="button" aria-label={copy.decrease} onClick={() => setCartQuantity(item.productId, item.variantId, item.quantity - 1)}>
                        −
                      </button>
                      <span>{item.quantity}</span>
                      <button type="button" aria-label={copy.increase} onClick={() => setCartQuantity(item.productId, item.variantId, item.quantity + 1)}>
                        +
                      </button>
                    </div>
                    <button type="button" className="bh-merch-guide" onClick={() => removeFromCart(item.productId, item.variantId)}>
                      {copy.remove}
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <p className="bh-merch-empty">{copy.cartEmpty}</p>
            )
          ) : null}

          {step === 'checkout' ? (
            <form id="bh-merch-checkout" className="bh-merch-checkout" onSubmit={submit} noValidate>
              <input tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: '-9999px' }} value={form.website} onChange={(e) => patch('website', e.target.value)} />
              <label>
                {copy.firstName}
                <input value={form.firstName} onChange={(e) => patch('firstName', e.target.value)} autoComplete="given-name" required aria-invalid={Boolean(fields.firstName)} />
              </label>
              <label>
                {copy.lastName}
                <input value={form.lastName} onChange={(e) => patch('lastName', e.target.value)} autoComplete="family-name" required aria-invalid={Boolean(fields.lastName)} />
              </label>
              <label>
                {copy.phone}
                <input value={form.phone} onChange={(e) => patch('phone', e.target.value)} autoComplete="tel" inputMode="tel" required aria-invalid={Boolean(fields.phone)} />
              </label>
              <label>
                {copy.city}
                <input value={form.city} onChange={(e) => patch('city', e.target.value)} autoComplete="address-level2" required aria-invalid={Boolean(fields.city)} />
              </label>
              <label>
                {copy.delivery}
                <select value={form.deliveryMethod} onChange={(e) => patch('deliveryMethod', e.target.value)} required>
                  {deliveryMethods.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label} {item.fee ? `· ${formatMad(item.fee, currency, locale)}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              {delivery?.requiresAddress !== false ? (
                <label>
                  {copy.address}
                  <textarea value={form.address} onChange={(e) => patch('address', e.target.value)} autoComplete="street-address" required aria-invalid={Boolean(fields.address)} />
                </label>
              ) : null}
              <label>
                {copy.payment}
                <select value={form.paymentMethod} onChange={(e) => patch('paymentMethod', e.target.value)} required>
                  {paymentMethods.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {copy.notes}
                <textarea value={form.notes} onChange={(e) => patch('notes', e.target.value)} />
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
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
              <span>{copy.subtotal}</span>
              <strong>{formatMad(step === 'checkout' ? total : subtotal, currency, locale)}</strong>
            </div>
            {step === 'cart' ? (
              <>
                <button type="button" className="bh-merch-order" disabled={!lines.length || settings?.orderingEnabled === false} onClick={startCheckout}>
                  {settings?.orderingEnabled === false ? copy.orderingClosed : copy.checkout}
                </button>
                <A href="/merchandising" onClick={onClose} className="bh-merch-share">
                  {copy.continueShopping}
                </A>
              </>
            ) : (
              <>
                <button type="submit" form="bh-merch-checkout" className="bh-merch-order" disabled={busy || !lines.length}>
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
    </div>
  )
}
