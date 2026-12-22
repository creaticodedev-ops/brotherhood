import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { bindOverlay, placeOverlay } from '../site/placeOverlay'
import { ChevronIcon } from './icons'

export const AdmField = ({ label, hint, error, htmlFor, children, className = '' }) => (
  <label className={`adm-field${error ? ' has-error' : ''}${className ? ` ${className}` : ''}`} htmlFor={htmlFor}>
    {label ? <span className="adm-field-label">{label}</span> : null}
    {children}
    {hint && !error ? <span className="adm-field-hint">{hint}</span> : null}
    {error ? <span className="adm-field-error">{error}</span> : null}
  </label>
)

export const AdmToggle = ({ checked, onChange, label, disabled = false }) => (
  <button
    type="button"
    role="switch"
    className={`adm-toggle${checked ? ' is-on' : ''}`}
    aria-checked={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
  >
    <i aria-hidden="true" />
    {label ? <span>{label}</span> : null}
  </button>
)

/** StoryEditor-grade publish switch used across admin desks */
export const CmsSwitch = ({ checked, onChange, title, hint, disabled = false }) => (
  <label className={`cms-switch${disabled ? ' is-disabled' : ''}`}>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    <span className="cms-switch-track" aria-hidden="true" />
    <span className="cms-switch-copy">
      <strong>{title}</strong>
      {hint ? <small>{hint}</small> : null}
    </span>
  </label>
)

export const CmdField = ({ label, hint, error, wide = false, children }) => (
  <label className={`cmd-field${wide ? ' is-wide' : ''}${error ? ' has-error' : ''}`}>
    {label ? <span>{label}</span> : null}
    {children}
    {hint && !error ? <small className="cms-field-hint">{hint}</small> : null}
    {error ? <small className="cms-field-error">{error}</small> : null}
  </label>
)

export const AdmSelect = ({ value, onChange, options = [], placeholder = '—', disabled = false, search = false, ariaLabel, clearable = true }) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [style, setStyle] = useState(null)
  const root = useRef(null)
  const menu = useRef(null)
  const searchRef = useRef(null)
  const listId = useId()
  const selected = options.find((item) => String(item.value) === String(value))
  const filtered = search
    ? options.filter((item) => String(item.label).toLowerCase().includes(query.trim().toLowerCase()))
    : options
  const rows = [...(clearable ? [{ value: '', label: placeholder, clear: true }] : []), ...filtered]

  const close = () => {
    setOpen(false)
    setQuery('')
  }

  useLayoutEffect(() => {
    if (!open) return undefined
    const reposition = () => setStyle(placeOverlay(root.current, menu.current))
    return bindOverlay(reposition)
  }, [open, rows.length, query])

  useEffect(() => {
    if (!open) return undefined
    const index = Math.max(0, rows.findIndex((item) => String(item.value) === String(value)))
    setActive(index)
    if (search) searchRef.current?.focus()
    const onDoc = (event) => {
      if (root.current?.contains(event.target) || menu.current?.contains(event.target)) return
      close()
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open, search])

  const choose = (next) => {
    onChange(next)
    close()
    root.current?.querySelector('.adm-select-trigger')?.focus()
  }

  const onKey = (event) => {
    if (disabled) return
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      setOpen(true)
      return
    }
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      root.current?.querySelector('.adm-select-trigger')?.focus()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => (rows.length ? (index + 1) % rows.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => (rows.length ? (index - 1 + rows.length) % rows.length : 0))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActive(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActive(Math.max(0, rows.length - 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (rows[active]) choose(rows[active].value)
    } else if (event.key === 'Tab') {
      close()
    }
  }

  return (
    <div className={`adm-select${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`} ref={root}>
      <button
        type="button"
        className="adm-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={onKey}
      >
        <span className={selected ? '' : 'is-placeholder'}>{selected?.label || placeholder}</span>
        <ChevronIcon />
      </button>
      {open
        ? createPortal(
            <div
              ref={menu}
              className="adm-select-menu is-portal"
              role="listbox"
              id={listId}
              style={style || { position: 'fixed', visibility: 'hidden' }}
              onKeyDown={onKey}
            >
              {search ? (
                <input
                  ref={searchRef}
                  className="adm-select-search"
                  value={query}
                  placeholder="…"
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={onKey}
                />
              ) : null}
              {rows.map((item, index) => {
                const on = String(item.value) === String(value)
                return (
                  <button
                    key={`${String(item.value)}-${index}`}
                    type="button"
                    role="option"
                    className={`${on ? 'is-active' : ''}${index === active ? ' is-focus' : ''}`}
                    aria-selected={on}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(item.value)}
                  >
                    {item.label}
                  </button>
                )
              })}
              {!rows.length ? <p className="adm-select-empty">—</p> : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

export const AdmDateField = ({ value, onChange, locale = 'fr', label, ariaLabel }) => {
  const [open, setOpen] = useState(false)
  const [style, setStyle] = useState(null)
  const root = useRef(null)
  const panel = useRef(null)
  const selected = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '')
  const today = new Date()
  const [cursor, setCursor] = useState(() =>
    selected ? { y: Number(selected[1]), m: Number(selected[2]) - 1 } : { y: today.getFullYear(), m: today.getMonth() },
  )
  const localeTag = locale === 'ar' ? 'ar-MA' : locale === 'en' ? 'en-GB' : 'fr-FR'
  const display = selected
    ? new Intl.DateTimeFormat(localeTag, { day: 'numeric', month: 'short', year: 'numeric' }).format(
        new Date(Number(selected[1]), Number(selected[2]) - 1, Number(selected[3])),
      )
    : label

  useLayoutEffect(() => {
    if (!open) return undefined
    const reposition = () => setStyle(placeOverlay(root.current, panel.current, { matchWidth: false }))
    return bindOverlay(reposition)
  }, [open, cursor.y, cursor.m])

  useEffect(() => {
    if (!open) return undefined
    const onDoc = (event) => {
      if (root.current?.contains(event.target) || panel.current?.contains(event.target)) return
      setOpen(false)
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

  const first = new Date(cursor.y, cursor.m, 1)
  const start = (first.getDay() + 6) % 7
  const count = new Date(cursor.y, cursor.m + 1, 0).getDate()
  const cells = [...Array.from({ length: start }, () => null), ...Array.from({ length: count }, (_, i) => i + 1)]
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(localeTag, { weekday: 'short' }).format(new Date(2026, 5, i + 1)),
  )
  const month = new Intl.DateTimeFormat(localeTag, { month: 'long', year: 'numeric' }).format(new Date(cursor.y, cursor.m, 1))
  const pad = (n) => String(n).padStart(2, '0')

  return (
    <div className={`adm-date${open ? ' is-open' : ''}`} ref={root}>
      <button
        type="button"
        className="adm-date-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel || label}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={selected ? '' : 'is-placeholder'}>{display}</span>
      </button>
      {open
        ? createPortal(
            <div
              ref={panel}
              className="adm-date-panel"
              role="dialog"
              aria-label={ariaLabel || label}
              style={{ ...(style || { position: 'fixed', visibility: 'hidden' }), width: '18.5rem' }}
            >
              <div className="adm-date-nav">
                <button type="button" onClick={() => setCursor((prev) => (prev.m === 0 ? { y: prev.y - 1, m: 11 } : { y: prev.y, m: prev.m - 1 }))}>
                  ‹
                </button>
                <strong>{month}</strong>
                <button type="button" onClick={() => setCursor((prev) => (prev.m === 11 ? { y: prev.y + 1, m: 0 } : { y: prev.y, m: prev.m + 1 }))}>
                  ›
                </button>
              </div>
              <div className="adm-date-week">
                {weekdays.map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </div>
              <div className="adm-date-grid">
                {cells.map((day, index) => {
                  if (!day) return <span key={`e-${index}`} />
                  const stamp = `${cursor.y}-${pad(cursor.m + 1)}-${pad(day)}`
                  return (
                    <button
                      key={stamp}
                      type="button"
                      className={stamp === value ? 'is-on' : undefined}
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
              {value ? (
                <button
                  type="button"
                  className="adm-date-clear"
                  onClick={() => {
                    onChange('')
                    setOpen(false)
                  }}
                >
                  {label}
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

export const AdmSection = ({ title, hint, open = true, onToggle, children, actions = null }) => (
  <section className={`adm-section${open ? ' is-open' : ''}`}>
    <header className="adm-section-head">
      <button type="button" className="adm-section-toggle" onClick={onToggle} aria-expanded={open}>
        <span>
          <strong>{title}</strong>
          {hint ? <small>{hint}</small> : null}
        </span>
        <ChevronIcon />
      </button>
      {actions}
    </header>
    {open ? <div className="adm-section-body">{children}</div> : null}
  </section>
)

export const AdmUpload = ({ label, accept, multiple = false, progress = null, onFiles, hint }) => (
  <div className="adm-upload">
    <label className="adm-upload-drop">
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(event) => {
          const files = [...(event.target.files || [])]
          event.target.value = ''
          if (files.length) onFiles(files)
        }}
      />
      <strong>{label}</strong>
      {hint ? <span>{hint}</span> : null}
      {progress != null ? <em>{progress}%</em> : null}
    </label>
    {progress != null ? (
      <div className="adm-upload-bar" aria-hidden="true">
        <i style={{ width: `${progress}%` }} />
      </div>
    ) : null}
  </div>
)

export const DeskShell = ({ title, lead, actions = null, notice = null, error = null, onDismissError, children }) => (
  <section className="adm-view desk-shell">
    <header className="adm-view-head desk-shell-head">
      <div>
        <h1>{title}</h1>
        {lead ? <p className="adm-lead">{lead}</p> : null}
      </div>
      {actions ? <div className="desk-shell-actions">{actions}</div> : null}
    </header>
    {notice ? (
      <p className="adm-banner is-ok" role="status">
        {notice}
      </p>
    ) : null}
    {error ? (
      <p className="adm-banner is-bad" role="alert">
        <span>{error.message || String(error)}</span>
        {onDismissError ? (
          <button type="button" className="adm-link" onClick={onDismissError}>
            ✕
          </button>
        ) : null}
      </p>
    ) : null}
    {children}
  </section>
)
