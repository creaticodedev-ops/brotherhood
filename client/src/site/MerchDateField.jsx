import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { addDaysYmd, todayYmd } from './merchDisplay'

const pad = (n) => String(n).padStart(2, '0')
const ymd = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`

const parse = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '')
  if (!match) return null
  return { y: Number(match[1]), m: Number(match[2]) - 1, d: Number(match[3]) }
}

const monthLabel = (y, m, locale) =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-FR', { month: 'long', year: 'numeric' }).format(
    new Date(y, m, 1),
  )

const weekdayLabels = (locale) => {
  const fmt = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-FR', { weekday: 'short' })
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2026, 5, i + 1)))
}

export const MerchDateField = ({ value, onChange, locale = 'fr', invalid = false, label, min, max, labelledBy, describedBy }) => {
  const id = useId()
  const root = useRef(null)
  const [open, setOpen] = useState(false)
  const selected = parse(value)
  const today = todayYmd()
  const minDay = min || today
  const maxDay = max || addDaysYmd(today, 180)
  const [cursor, setCursor] = useState(() => selected || parse(today))

  useEffect(() => {
    if (!open) return undefined
    const onDoc = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const days = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1)
    const start = (first.getDay() + 6) % 7
    const count = new Date(cursor.y, cursor.m + 1, 0).getDate()
    const cells = []
    for (let i = 0; i < start; i += 1) cells.push(null)
    for (let d = 1; d <= count; d += 1) cells.push(d)
    return cells
  }, [cursor.y, cursor.m])

  const display = selected
    ? new Intl.DateTimeFormat(locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date(selected.y, selected.m, selected.d))
    : label

  return (
    <div className={`bh-merch-date${open ? ' is-open' : ''}${invalid ? ' is-invalid' : ''}`} ref={root}>
      <button
        type="button"
        id={id}
        className="bh-merch-date-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={labelledBy}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onClick={() => {
          setCursor(selected || parse(today))
          setOpen((value) => !value)
        }}
      >
        <span className={selected ? '' : 'is-placeholder'}>{display}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className="bh-merch-date-panel" role="dialog" aria-label={label}>
          <div className="bh-merch-date-nav">
            <button type="button" onClick={() => setCursor((prev) => (prev.m === 0 ? { y: prev.y - 1, m: 11, d: 1 } : { y: prev.y, m: prev.m - 1, d: 1 }))}>
              ‹
            </button>
            <strong>{monthLabel(cursor.y, cursor.m, locale)}</strong>
            <button type="button" onClick={() => setCursor((prev) => (prev.m === 11 ? { y: prev.y + 1, m: 0, d: 1 } : { y: prev.y, m: prev.m + 1, d: 1 }))}>
              ›
            </button>
          </div>
          <div className="bh-merch-date-week">
            {weekdayLabels(locale).map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="bh-merch-date-grid">
            {days.map((day, index) => {
              if (!day) return <span key={`e-${index}`} />
              const stamp = ymd(cursor.y, cursor.m, day)
              const disabled = stamp < minDay || stamp > maxDay
              return (
                <button
                  key={stamp}
                  type="button"
                  className={`${stamp === value ? 'is-on' : ''}${stamp === today ? ' is-today' : ''}`}
                  disabled={disabled}
                  onClick={() => {
                    onChange(stamp)
                    setOpen(false)
                  }}
                >
                  {day}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}
