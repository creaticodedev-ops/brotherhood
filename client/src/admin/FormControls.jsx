import { useEffect, useId, useRef, useState } from 'react'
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
  const root = useRef(null)
  const listId = useId()
  const selected = options.find((item) => String(item.value) === String(value))
  const filtered = search
    ? options.filter((item) => String(item.label).toLowerCase().includes(query.trim().toLowerCase()))
    : options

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
        onClick={() => setOpen((value) => !value)}
      >
        <span className={selected ? '' : 'is-placeholder'}>{selected?.label || placeholder}</span>
        <ChevronIcon />
      </button>
      {open ? (
        <div className="adm-select-menu" role="listbox" id={listId}>
          {search ? (
            <input
              className="adm-select-search"
              value={query}
              autoFocus
              placeholder="…"
              onChange={(event) => setQuery(event.target.value)}
              onClick={(event) => event.stopPropagation()}
            />
          ) : null}
          {clearable ? (
            <button
              type="button"
              role="option"
              className={!value ? 'is-active' : undefined}
              aria-selected={!value}
              onClick={() => {
                onChange('')
                setOpen(false)
                setQuery('')
              }}
            >
              {placeholder}
            </button>
          ) : null}
          {filtered.map((item) => (
            <button
              key={String(item.value)}
              type="button"
              role="option"
              className={String(item.value) === String(value) ? 'is-active' : undefined}
              aria-selected={String(item.value) === String(value)}
              onClick={() => {
                onChange(item.value)
                setOpen(false)
                setQuery('')
              }}
            >
              {item.label}
            </button>
          ))}
          {!filtered.length ? <p className="adm-select-empty">—</p> : null}
        </div>
      ) : null}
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
