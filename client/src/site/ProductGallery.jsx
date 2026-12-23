import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MERCH_WIDTHS, merchOriginalUrl } from './merchImage.js'
import { MerchImage } from './MerchPicture.jsx'

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const isRtl = () => typeof document !== 'undefined' && document.documentElement.dir === 'rtl'

export const ProductGallery = ({ images = [], title = '', labels = {} }) => {
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [ready, setReady] = useState(() => new Set())
  const [seen, setSeen] = useState(() => new Set([0, 1]))
  const trackRef = useRef(null)
  const thumbsRef = useRef(null)
  const slideRefs = useRef([])
  const ignoreClick = useRef(false)
  const goRef = useRef(() => {})
  const view = useRef({ scale: 1, offset: { x: 0, y: 0 } })
  const gesture = useRef({
    pointers: new Map(),
    startDist: 0,
    startScale: 1,
    startOffset: { x: 0, y: 0 },
    startMid: { x: 0, y: 0 },
    swipeX: 0,
    swipeY: 0,
    dragging: false,
    pinched: false,
  })

  const count = images.length
  const current = images[active] || null
  const imageKey = images.map((image) => image?.src || '').join('|')

  view.current = { scale, offset }

  useEffect(() => {
    setActive(0)
    setScale(1)
    setOffset({ x: 0, y: 0 })
    setReady(new Set())
    setSeen(new Set([0, 1]))
    setOpen(false)
    const track = trackRef.current
    if (track) track.scrollTo({ left: 0, behavior: 'auto' })
  }, [imageKey])

  useEffect(() => {
    setSeen((prev) => {
      const next = new Set(prev)
      next.add(active)
      next.add((active + 1) % Math.max(1, count))
      next.add((active - 1 + count) % Math.max(1, count))
      return next
    })
  }, [active, count])

  useEffect(() => {
    const track = trackRef.current
    if (!track || !count) return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.55)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (!visible) return
        const index = Number(visible.target.getAttribute('data-index'))
        if (Number.isFinite(index)) setActive(index)
      },
      { root: track, threshold: [0.55, 0.75] },
    )
    slideRefs.current.forEach((node) => node && observer.observe(node))
    return () => observer.disconnect()
  }, [count, imageKey])

  useEffect(() => {
    const rail = thumbsRef.current
    const thumb = rail?.querySelector(`[data-thumb="${active}"]`)
    if (!rail || !thumb) return
    const left = thumb.offsetLeft - (rail.clientWidth - thumb.clientWidth) / 2
    rail.scrollTo({ left, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [active])

  useEffect(() => {
    const node = trackRef.current?.querySelector(`.bh-merch-slide[data-index="${active}"] img`)
    if (node?.complete) markReady(current?.src)
  }, [active, current?.src])

  useEffect(() => {
    const onKey = (event) => {
      const tag = event.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) return
      if (event.key === 'Escape' && open) setOpen(false)
      if (event.key === 'ArrowRight') goRef.current(isRtl() ? -1 : 1)
      if (event.key === 'ArrowLeft') goRef.current(isRtl() ? 1 : -1)
      if (!open) return
      if (event.key === '+' || event.key === '=') setScale((value) => clamp(value + 0.25, 1, 4))
      if (event.key === '-') setScale((value) => clamp(value - 0.25, 1, 4))
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, count])

  useEffect(() => {
    if (!open) return undefined
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [open])

  useEffect(() => {
    if (scale !== 1) return
    setOffset((prev) => (prev.x === 0 && prev.y === 0 ? prev : { x: 0, y: 0 }))
  }, [scale, active])

  const markReady = (src) => {
    if (!src) return
    setReady((prev) => {
      if (prev.has(src)) return prev
      const next = new Set(prev)
      next.add(src)
      return next
    })
  }

  const scrollToIndex = (index, instant = false) => {
    const track = trackRef.current
    const slide = slideRefs.current[index]
    if (!track || !slide) return
    const reduced = instant || prefersReducedMotion()
    const rtl = getComputedStyle(track).direction === 'rtl'
    const left = rtl ? slide.offsetLeft - track.clientWidth + slide.clientWidth : slide.offsetLeft
    track.scrollTo({ left: rtl ? -Math.abs(left) : left, behavior: reduced ? 'auto' : 'smooth' })
    setActive(index)
  }

  const go = (delta) => {
    if (count < 2) return
    const next = (active + delta + count) % count
    setScale(1)
    setOffset({ x: 0, y: 0 })
    scrollToIndex(next)
  }
  goRef.current = go

  const select = (index) => {
    if (index === active) return
    setScale(1)
    setOffset({ x: 0, y: 0 })
    scrollToIndex(index)
  }

  const openAt = (index) => {
    if (ignoreClick.current) {
      ignoreClick.current = false
      return
    }
    setActive(index)
    setScale(1)
    setOffset({ x: 0, y: 0 })
    setOpen(true)
  }

  const onLightboxPointerDown = (event) => {
    const state = gesture.current
    event.currentTarget.setPointerCapture?.(event.pointerId)
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    state.pinched = false
    if (state.pointers.size === 2) {
      const [a, b] = [...state.pointers.values()]
      state.startDist = distance(a, b) || 1
      state.startScale = view.current.scale
      state.startOffset = { ...view.current.offset }
      state.startMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      state.dragging = false
      return
    }
    state.swipeX = event.clientX
    state.swipeY = event.clientY
    state.startOffset = { ...view.current.offset }
    state.dragging = view.current.scale > 1
  }

  const onLightboxPointerMove = (event) => {
    const state = gesture.current
    if (!state.pointers.has(event.pointerId)) return
    state.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (state.pointers.size === 2) {
      const [a, b] = [...state.pointers.values()]
      const next = clamp(state.startScale * (distance(a, b) / (state.startDist || 1)), 1, 4)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      state.pinched = true
      setScale(next)
      setOffset({
        x: state.startOffset.x + (mid.x - state.startMid.x),
        y: state.startOffset.y + (mid.y - state.startMid.y),
      })
      return
    }
    if (!state.dragging) return
    setOffset({
      x: state.startOffset.x + (event.clientX - state.swipeX),
      y: state.startOffset.y + (event.clientY - state.swipeY),
    })
  }

  const onLightboxPointerUp = (event) => {
    const state = gesture.current
    const startX = state.swipeX
    const startY = state.swipeY
    state.pointers.delete(event.pointerId)
    if (state.pointers.size < 2) state.startDist = 0
    if (state.pointers.size) return
    const dx = event.clientX - startX
    const dy = event.clientY - startY
    const swiped = !state.pinched && view.current.scale <= 1.02 && Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)
    state.dragging = false
    state.pinched = false
    if (swiped) go((isRtl() ? dx > 0 : dx < 0) ? 1 : -1)
    else if (view.current.scale <= 1.02) {
      setScale(1)
      setOffset({ x: 0, y: 0 })
    }
  }

  const onWheel = (event) => {
    if (!open) return
    event.preventDefault()
    setScale((value) => clamp(value + (event.deltaY < 0 ? 0.15 : -0.15), 1, 4))
  }

  const onTrackPointerDown = (event) => {
    ignoreClick.current = false
    gesture.current.swipeX = event.clientX
    gesture.current.swipeY = event.clientY
  }

  const onTrackPointerUp = (event) => {
    const dx = Math.abs(event.clientX - gesture.current.swipeX)
    const dy = Math.abs(event.clientY - gesture.current.swipeY)
    if (dx > 8 || dy > 8) ignoreClick.current = true
  }

  return (
    <div className={`bh-merch-gallery${ready.has(current?.src) ? ' is-ready' : ''}`}>
      <div className="bh-merch-main-shot">
        <div
          className="bh-merch-track"
          ref={trackRef}
          onPointerDown={onTrackPointerDown}
          onPointerUp={onTrackPointerUp}
          onPointerCancel={() => {
            ignoreClick.current = true
          }}
        >
          {images.length ? (
            images.map((image, index) => (
              <button
                key={`${image.src}-${index}`}
                type="button"
                className="bh-merch-slide"
                data-index={index}
                ref={(node) => {
                  slideRefs.current[index] = node
                }}
                onClick={() => openAt(index)}
                aria-label={`${labels.image || 'Image'} ${index + 1}`}
              >
                {seen.has(index) || index === 0 ? (
                  <MerchImage
                    src={image.src}
                    alt={image.alt || title}
                    widths={MERCH_WIDTHS.gallery}
                    sizes="(max-width: 919px) 100vw, 52vw"
                    width={960}
                    height={1200}
                    priority={index === 0}
                    lazy={index !== 0}
                    onLoad={() => markReady(image.src)}
                  />
                ) : (
                  <span className="bh-merch-shot-empty" aria-hidden="true" />
                )}
              </button>
            ))
          ) : (
            <div className="bh-merch-shot-empty" aria-hidden="true" />
          )}
        </div>
        {count ? (
          <>
            <p className="bh-merch-counter" aria-live="polite">
              <span dir="ltr">
                {active + 1}/{count}
              </span>
            </p>
            {count > 1 ? (
              <>
                <button
                  type="button"
                  className="bh-merch-nav is-prev"
                  onClick={(event) => {
                    event.stopPropagation()
                    go(-1)
                  }}
                  aria-label={labels.prev || 'Previous'}
                >
                  <span className="bh-merch-nav-icon" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="bh-merch-nav is-next"
                  onClick={(event) => {
                    event.stopPropagation()
                    go(1)
                  }}
                  aria-label={labels.next || 'Next'}
                >
                  <span className="bh-merch-nav-icon" aria-hidden="true" />
                </button>
              </>
            ) : null}
            <button type="button" className="bh-merch-fs" onClick={() => openAt(active)} aria-label={labels.fullscreen || 'Fullscreen'}>
              <span aria-hidden="true">⛶</span>
            </button>
          </>
        ) : null}
      </div>

      {count > 1 ? (
        <div className="bh-merch-thumbs" role="list" ref={thumbsRef}>
          {images.map((image, index) => (
            <button
              key={`thumb-${image.src}-${index}`}
              type="button"
              role="listitem"
              data-thumb={index}
              className={`bh-merch-thumb${index === active ? ' is-active' : ''}`}
              onClick={() => select(index)}
              aria-label={`${labels.image || 'Image'} ${index + 1}`}
              aria-current={index === active ? 'true' : undefined}
            >
              <MerchImage src={image.src} alt="" widths={MERCH_WIDTHS.thumb} sizes="64px" width={96} height={120} lazy />
            </button>
          ))}
        </div>
      ) : null}

      {open && current
        ? createPortal(
            <div className="bh-merch-lightbox is-pro" role="dialog" aria-modal="true" aria-label={labels.fullscreen || 'Fullscreen'}>
              <div className="bh-merch-lightbox-bar">
                <span dir="ltr">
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
              {count > 1 ? (
                <>
                  <button type="button" className="bh-merch-lightbox-nav is-prev" onClick={() => go(-1)} aria-label={labels.prev || 'Previous'}>
                    <span className="bh-merch-nav-icon" aria-hidden="true" />
                  </button>
                  <button type="button" className="bh-merch-lightbox-nav is-next" onClick={() => go(1)} aria-label={labels.next || 'Next'}>
                    <span className="bh-merch-nav-icon" aria-hidden="true" />
                  </button>
                </>
              ) : null}
              <div
                className={`bh-merch-lightbox-stage${scale > 1 ? ' is-zoomed' : ''}`}
                onWheel={onWheel}
                onPointerDown={onLightboxPointerDown}
                onPointerMove={onLightboxPointerMove}
                onPointerUp={onLightboxPointerUp}
                onPointerCancel={onLightboxPointerUp}
                onDoubleClick={() => setScale((value) => (value > 1 ? 1 : 2.2))}
              >
                <img
                  src={merchOriginalUrl(current.src)}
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
