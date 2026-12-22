import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export const ProductGallery = ({ images = [], title = '', labels = {} }) => {
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [ready, setReady] = useState(false)
  const [fadeFrom, setFadeFrom] = useState(null)
  const drag = useRef(null)
  const touch = useRef({ x: 0 })
  const stageRef = useRef(null)
  const currentRef = useRef(null)
  const reduced = useRef(false)

  const count = images.length
  const current = images[active] || null
  const imageKey = images.map((image) => image?.src || '').join('|')

  useEffect(() => {
    reduced.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }, [])

  useEffect(() => {
    setActive(0)
    setScale(1)
    setOffset({ x: 0, y: 0 })
    setReady(false)
    setFadeFrom(null)
  }, [imageKey])

  useEffect(() => {
    if (!open) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
      if (event.key === 'ArrowRight') setActive((index) => (index + 1) % Math.max(1, count))
      if (event.key === 'ArrowLeft') setActive((index) => (index - 1 + count) % Math.max(1, count))
      if (event.key === '+' || event.key === '=') setScale((value) => clamp(value + 0.25, 1, 4))
      if (event.key === '-') setScale((value) => clamp(value - 0.25, 1, 4))
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      document.removeEventListener('keydown', onKey)
    }
  }, [open, count])

  useEffect(() => {
    if (scale !== 1) return
    setOffset((prev) => (prev.x === 0 && prev.y === 0 ? prev : { x: 0, y: 0 }))
  }, [scale, active])

  useEffect(() => {
    if (currentRef.current?.complete) {
      setReady(true)
      setFadeFrom(null)
    }
  }, [current?.src])

  useEffect(() => {
    const next = images[(active + 1) % Math.max(1, count)]
    if (!next?.src) return undefined
    const img = new Image()
    img.decoding = 'async'
    img.src = next.src
    return undefined
  }, [active, count, images])

  const go = (delta) => {
    setActive((index) => {
      const next = (index + delta + count) % Math.max(1, count)
      if (!reduced.current) setFadeFrom(images[index] || null)
      return next
    })
  }

  const select = (index) => {
    if (index === active) return
    if (!reduced.current) setFadeFrom(images[active] || null)
    setActive(index)
  }

  const onPointerDown = (event) => {
    if (scale <= 1) return
    drag.current = { x: event.clientX - offset.x, y: event.clientY - offset.y, pointerId: event.pointerId }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  const onPointerMove = (event) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return
    setOffset({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y })
  }

  const onPointerUp = () => {
    drag.current = null
  }

  const onWheel = (event) => {
    if (!open) return
    event.preventDefault()
    const next = clamp(scale + (event.deltaY < 0 ? 0.15 : -0.15), 1, 4)
    setScale(next)
  }

  return (
    <div className={`bh-merch-gallery${ready ? ' is-ready' : ''}`}>
      <div
        className="bh-merch-main-shot"
        ref={stageRef}
        onTouchStart={(event) => {
          touch.current.x = event.changedTouches[0]?.clientX || 0
        }}
        onTouchEnd={(event) => {
          const x = event.changedTouches[0]?.clientX || 0
          const delta = x - touch.current.x
          if (Math.abs(delta) < 40) return
          go(delta < 0 ? 1 : -1)
        }}
      >
        {fadeFrom ? (
          <img className="bh-merch-shot-prev" src={fadeFrom.src} alt="" aria-hidden="true" />
        ) : null}
        {current ? (
          <img
            key={current.src}
            className="bh-merch-shot-current"
            src={current.src}
            alt={current.alt || title}
            width="960"
            height="1200"
            fetchPriority="high"
            decoding="async"
            ref={currentRef}
            onLoad={() => {
              setReady(true)
              window.setTimeout(() => setFadeFrom(null), reduced.current ? 0 : 280)
            }}
            onClick={() => setOpen(true)}
          />
        ) : (
          <div className="bh-merch-shot-empty" aria-hidden="true" />
        )}
        {count ? (
          <button type="button" className="bh-merch-fs" onClick={() => setOpen(true)} aria-label={labels.fullscreen || 'Fullscreen'}>
            <span aria-hidden="true">⛶</span>
          </button>
        ) : null}
      </div>

      {count > 1 ? (
        <div className="bh-merch-thumbs" role="list">
          {images.map((image, index) => (
            <button
              key={image.src}
              type="button"
              className={`bh-merch-thumb${index === active ? ' is-active' : ''}`}
              onClick={() => select(index)}
              aria-label={`${labels.image || 'Image'} ${index + 1}`}
              aria-current={index === active ? 'true' : undefined}
            >
              <img src={image.src} alt="" loading="lazy" decoding="async" width="240" height="240" />
            </button>
          ))}
        </div>
      ) : null}

      {open && current
        ? createPortal(
        <div className="bh-merch-lightbox is-pro" role="dialog" aria-modal="true" aria-label={labels.fullscreen || 'Fullscreen'}>
          <div className="bh-merch-lightbox-bar">
            <span>
              {active + 1} / {count}
            </span>
            <div className="bh-merch-lightbox-tools">
              <button type="button" onClick={() => setScale((value) => clamp(value - 0.25, 1, 4))} aria-label={labels.zoomOut || 'Zoom out'}>
                −
              </button>
              <button type="button" onClick={() => setScale(1)} aria-label={labels.resetZoom || 'Reset'}>
                {Math.round(scale * 100)}%
              </button>
              <button type="button" onClick={() => setScale((value) => clamp(value + 0.25, 1, 4))} aria-label={labels.zoomIn || 'Zoom in'}>
                +
              </button>
              <button type="button" onClick={() => setOpen(false)} aria-label={labels.close || 'Close'}>
                ×
              </button>
            </div>
          </div>
          <button type="button" className="bh-merch-lightbox-nav is-prev" onClick={() => go(-1)} aria-label={labels.prev || 'Previous'} disabled={count < 2}>
            ‹
          </button>
          <button type="button" className="bh-merch-lightbox-nav is-next" onClick={() => go(1)} aria-label={labels.next || 'Next'} disabled={count < 2}>
            ›
          </button>
          <div
            className={`bh-merch-lightbox-stage${scale > 1 ? ' is-zoomed' : ''}`}
            onWheel={onWheel}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onDoubleClick={() => setScale((value) => (value > 1 ? 1 : 2.2))}
          >
            <img
              src={current.src}
              alt={current.alt || title}
              draggable={false}
              style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})` }}
            />
          </div>
        </div>,
        document.body,
      )
        : null}
    </div>
  )
}
