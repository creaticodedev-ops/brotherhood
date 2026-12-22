import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { bindOverlay, placeOverlay } from './placeOverlay'

export const MerchSelect = ({ value, onChange, options = [], placeholder, ariaLabel, disabled = false }) => {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [style, setStyle] = useState(null)
  const root = useRef(null)
  const menu = useRef(null)
  const listId = useId()
  const items = [{ value: '', label: placeholder }, ...options]
  const selected = items.find((item) => String(item.value) === String(value)) || items[0]

  const close = () => setOpen(false)

  useLayoutEffect(() => {
    if (!open) return undefined
    const reposition = () => setStyle(placeOverlay(root.current, menu.current))
    return bindOverlay(reposition)
  }, [open, items.length])

  useEffect(() => {
    if (!open) return undefined
    const index = Math.max(0, items.findIndex((item) => String(item.value) === String(value)))
    setActive(index)
    const onDoc = (event) => {
      if (root.current?.contains(event.target) || menu.current?.contains(event.target)) return
      close()
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open, value, items])

  const choose = (next) => {
    onChange(next)
    close()
    root.current?.querySelector('button')?.focus()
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
      root.current?.querySelector('button')?.focus()
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => (index + 1) % items.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => (index - 1 + items.length) % items.length)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActive(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActive(items.length - 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      choose(items[active]?.value ?? '')
    } else if (event.key === 'Tab') {
      close()
    }
  }

  return (
    <div className={`bh-merch-select${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`} ref={root}>
      <button
        type="button"
        className="bh-merch-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={onKey}
      >
        <span>{selected?.label || placeholder}</span>
        <i aria-hidden="true" />
      </button>
      {open
        ? createPortal(
            <div
              ref={menu}
              className="bh-merch-select-menu"
              role="listbox"
              id={listId}
              tabIndex={-1}
              style={style || { position: 'fixed', visibility: 'hidden' }}
              onKeyDown={onKey}
            >
              {items.map((item, index) => {
                const on = String(item.value) === String(value)
                return (
                  <button
                    key={`${item.value || 'all'}-${index}`}
                    type="button"
                    role="option"
                    aria-selected={on}
                    className={`${on ? 'is-on' : ''}${index === active ? ' is-active' : ''}`}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => choose(item.value)}
                  >
                    <span>{item.label}</span>
                    {on ? <em aria-hidden="true">✓</em> : null}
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
