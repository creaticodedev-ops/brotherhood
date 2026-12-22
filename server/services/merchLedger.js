import { shopTodayYmd } from './merchDisplay.js'

export const PAYMENT_METHODS = ['cash', 'transfer', 'card', 'cheque', 'cod', 'manual', 'other']

export const toCents = (value) => {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return null
  return Math.round(amount * 100)
}

export const fromCents = (cents) => Math.round(Number(cents) || 0) / 100

export const parseAmountToCents = (value) => {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    const cents = Math.round(value * 100)
    if (Math.abs(value * 100 - cents) > 1e-6) return null
    return cents
  }
  if (typeof value !== 'string') return null
  const normalized = value.trim().replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  return toCents(normalized)
}

const paymentRows = (order) => (Array.isArray(order?.payments) ? order.payments : [])

export const confirmedCentsOf = (order) => {
  const rows = paymentRows(order)
  if (rows.length) {
    return rows.reduce((sum, item) => (item?.status === 'confirmed' ? sum + (Number(item.amountCents) || 0) : sum), 0)
  }
  if (order?.paymentStatus === 'confirmed') return Math.max(0, toCents(order.total || 0) || 0)
  return 0
}

export const derivePaymentStatus = (order, collectedCents, totalCents) => {
  if (order?.paymentStatus === 'refunded' || order?.paymentStatus === 'failed') return order.paymentStatus
  if (collectedCents <= 0) return 'pending'
  if (collectedCents < totalCents) return 'partial'
  return 'confirmed'
}

export const ledgerSnapshot = (order, today = shopTodayYmd()) => {
  const totalCents = Math.max(0, toCents(order?.total || 0) || 0)
  const collectedCents = Math.min(totalCents, Math.max(0, confirmedCentsOf(order)))
  const remainingCents = Math.max(0, totalCents - collectedCents)
  const status = derivePaymentStatus(order, collectedCents, totalCents)
  const planned = String(order?.plannedPaymentDate || '')
  const overdue =
    remainingCents > 0 &&
    order?.status !== 'cancelled' &&
    status !== 'refunded' &&
    status !== 'failed' &&
    /^\d{4}-\d{2}-\d{2}$/.test(planned) &&
    planned < today

  const payments = paymentRows(order).map((item) => ({
    id: item.id,
    amount: fromCents(item.amountCents),
    amountCents: Number(item.amountCents) || 0,
    paidAt: item.paidAt || '',
    method: item.method || '',
    reference: item.reference || '',
    note: item.note || '',
    status: item.status || 'confirmed',
    recordedBy: item.recordedBy || '',
    recordedAt: item.recordedAt || null,
    reversedBy: item.reversedBy || '',
    reversedAt: item.reversedAt || null,
    reversalReason: item.reversalReason || '',
    correctionOf: item.correctionOf || '',
  }))

  if (!payments.length && order?.paymentStatus === 'confirmed' && totalCents > 0) {
    payments.push({
      id: 'legacy-confirmed',
      amount: fromCents(totalCents),
      amountCents: totalCents,
      paidAt: '',
      method: order.paymentMethod || 'legacy',
      reference: '',
      note: '',
      status: 'confirmed',
      recordedBy: 'system',
      recordedAt: order.updatedAt || order.createdAt || null,
      reversedBy: '',
      reversedAt: null,
      reversalReason: '',
      correctionOf: '',
      legacy: true,
    })
  }

  return {
    totalCents,
    collectedCents,
    remainingCents,
    collected: fromCents(collectedCents),
    remaining: fromCents(remainingCents),
    total: fromCents(totalCents),
    status,
    overdue,
    payments,
  }
}

export const presentPayments = (order, today) => {
  const snap = ledgerSnapshot(order, today)
  return {
    paymentStatus: snap.status,
    collected: snap.collected,
    remaining: snap.remaining,
    paymentOverdue: snap.overdue,
    payments: snap.payments,
  }
}
