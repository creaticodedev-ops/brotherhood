import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { bindOverlay, placeOverlay } from '../site/placeOverlay'

export const BhSelect = ({
  value,
  onChange,
  options = [],
  placeholder = '—',
  disabled = false,
  search = false,
  ariaLabel,
  clearable = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [style, setStyle] = useState(null)
  const root = useRef(null)
  const menu = useRef(null)
  const searchRef = useRef(null)
  const listId = useId()
  const selected = options.find((item) => String(item.value) === String(value))
  const filtered = search ? options.filter((item) => String(item.label).toLowerCase().includes(query.trim().toLowerCase())) : options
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
    root.current?.querySelector('.bh-select-trigger')?.focus()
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
      root.current?.querySelector('.bh-select-trigger')?.focus()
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
    <div className={`bh-select${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}${className ? ` ${className}` : ''}`} ref={root}>
      <button
        type="button"
        className="bh-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={onKey}
      >
        <span className={selected ? '' : 'is-placeholder'}>{selected?.label || placeholder}</span>
        <i aria-hidden="true" />
      </button>
      {open
        ? createPortal(
            <div ref={menu} className="bh-select-menu" role="listbox" id={listId} style={style || { position: 'fixed', visibility: 'hidden' }} onKeyDown={onKey}>
              {search ? (
                <input
                  ref={searchRef}
                  className="bh-select-search"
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
              {!rows.length ? <p className="bh-select-empty">—</p> : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

export const BhMultiSelect = ({ values = [], onChange, options = [], placeholder = '—', ariaLabel, disabled = false }) => {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [style, setStyle] = useState(null)
  const root = useRef(null)
  const menu = useRef(null)
  const listId = useId()
  const selected = options.filter((item) => values.includes(item.value))

  useLayoutEffect(() => {
    if (!open) return undefined
    return bindOverlay(() => setStyle(placeOverlay(root.current, menu.current)))
  }, [open, options.length])

  useEffect(() => {
    if (!open) return undefined
    const onDoc = (event) => {
      if (root.current?.contains(event.target) || menu.current?.contains(event.target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  const toggle = (value) => {
    onChange(values.includes(value) ? values.filter((item) => item !== value) : [...values, value])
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
      setOpen(false)
      root.current?.querySelector('.bh-select-trigger')?.focus()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => (options.length ? (index + 1) % options.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => (options.length ? (index - 1 + options.length) % options.length : 0))
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActive(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActive(Math.max(0, options.length - 1))
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (options[active]) toggle(options[active].value)
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className={`bh-select bh-multiselect${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`} ref={root}>
      <button
        type="button"
        className="bh-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={onKey}
      >
        <span className={selected.length ? '' : 'is-placeholder'}>{selected.length ? selected.map((item) => item.label).join(', ') : placeholder}</span>
        <i aria-hidden="true" />
      </button>
      {open
        ? createPortal(
            <div ref={menu} className="bh-select-menu" role="listbox" aria-multiselectable="true" id={listId} style={style || { position: 'fixed', visibility: 'hidden' }} onKeyDown={onKey}>
              {options.map((item, index) => {
                const on = values.includes(item.value)
                return (
                  <button
                    key={item.value}
                    type="button"
                    role="option"
                    className={`${on ? 'is-active' : ''}${index === active ? ' is-focus' : ''}`}
                    aria-selected={on}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => toggle(item.value)}
                  >
                    <BhCheckMark checked={on} />
                    {item.label}
                  </button>
                )
              })}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

const BhCheckMark = ({ checked }) => <span className={`bh-check-box${checked ? ' is-on' : ''}`} aria-hidden="true" />

export const BhCheck = ({ checked, onChange, label, disabled = false, id, describedBy }) => {
  const autoId = useId()
  const fieldId = id || autoId
  return (
    <label className={`bh-check${disabled ? ' is-disabled' : ''}`} htmlFor={fieldId}>
      <input
        id={fieldId}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.checked)}
      />
      <BhCheckMark checked={checked} />
      {label ? <span>{label}</span> : null}
    </label>
  )
}

export const BhRadio = ({ name, value, checked, onChange, label, disabled = false }) => {
  const id = useId()
  return (
    <label className={`bh-radio${checked ? ' is-on' : ''}${disabled ? ' is-disabled' : ''}`} htmlFor={id}>
      <input id={id} type="radio" name={name} value={value} checked={checked} disabled={disabled} onChange={() => onChange(value)} />
      <span className="bh-radio-dot" aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </label>
  )
}

export const BhFile = ({ label, hint, accept, multiple = false, disabled = false, fileName, onFiles }) => (
  <label className={`bh-file${disabled ? ' is-disabled' : ''}`}>
    <input
      type="file"
      accept={accept}
      multiple={multiple}
      disabled={disabled}
      onChange={(event) => {
        const files = [...(event.target.files || [])]
        event.target.value = ''
        if (files.length) onFiles(files)
      }}
    />
    <strong>{fileName || label}</strong>
    {hint ? <span>{hint}</span> : null}
  </label>
)

const HOURS = Array.from({ length: 24 }, (_, n) => String(n).padStart(2, '0'))
const MINUTES = Array.from({ length: 60 }, (_, n) => String(n).padStart(2, '0'))

export const BhTime = ({ value, onChange, ariaLabel, disabled = false }) => {
  const match = /^(\d{2}):(\d{2})$/.exec(value || '')
  const hour = match?.[1] || ''
  const minute = match?.[2] || ''
  const emit = (nextHour, nextMinute) => {
    if (!nextHour && !nextMinute) onChange('')
    else onChange(`${nextHour || '00'}:${nextMinute || '00'}`)
  }
  return (
    <div className="bh-time" role="group" aria-label={ariaLabel}>
      <BhSelect
        value={hour}
        disabled={disabled}
        placeholder="HH"
        ariaLabel={ariaLabel ? `${ariaLabel} HH` : 'HH'}
        options={HOURS.map((item) => ({ value: item, label: item }))}
        onChange={(next) => emit(next, minute)}
      />
      <span aria-hidden="true">:</span>
      <BhSelect
        value={minute}
        disabled={disabled}
        placeholder="MM"
        ariaLabel={ariaLabel ? `${ariaLabel} MM` : 'MM'}
        search
        options={MINUTES.map((item) => ({ value: item, label: item }))}
        onChange={(next) => emit(hour, next)}
      />
    </div>
  )
}

export const BhNumber = ({ value, onChange, min, max, step = '1', disabled = false, placeholder, ariaLabel, id, required = false, name }) => (
  <input
    id={id}
    name={name}
    className="bh-number"
    type="text"
    inputMode="decimal"
    value={value}
    min={min}
    max={max}
    step={step}
    disabled={disabled}
    required={required}
    placeholder={placeholder}
    aria-label={ariaLabel}
    onChange={(event) => onChange(event.target.value)}
  />
)
