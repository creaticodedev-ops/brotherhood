import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { trackDossierEvent } from './api'

const PdfCanvas = lazy(() => import('./PdfCanvas').then((module) => ({ default: module.PdfCanvas })))

/** Inline magazine-style dossier reader — the PDF is the page, not a modal preview. */
export const DossierViewer = ({ dossier, copy, shareUrl }) => {
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(0)
  const [scale, setScale] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  const [ready, setReady] = useState(false)
  const shellRef = useRef(null)
  const tracked = useRef(false)

  const pdfUrl = dossier?.slug ? `/api/sponsorship/${encodeURIComponent(dossier.slug)}/pdf` : ''
  const link = shareUrl || `${window.location.origin}/sponsorship/${dossier?.slug || ''}`

  useEffect(() => {
    setPage(1)
    setPages(0)
    setError(false)
    setReady(false)
    tracked.current = false
  }, [dossier?.slug])

  useEffect(() => {
    if (!dossier?.slug || tracked.current) return
    tracked.current = true
    trackDossierEvent(dossier.slug, 'view')
  }, [dossier?.slug])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape' && document.fullscreenElement) document.exitFullscreen?.()
      if (event.key === 'ArrowRight') setPage((value) => Math.min(pages || value, value + 1))
      if (event.key === 'ArrowLeft') setPage((value) => Math.max(1, value - 1))
      if (event.key === '+' || event.key === '=') setScale((value) => Math.min(2.4, Math.round((value + 0.15) * 100) / 100))
      if (event.key === '-') setScale((value) => Math.max(0.55, Math.round((value - 0.15) * 100) / 100))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pages])

  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await shellRef.current?.requestFullscreen?.()
        setFullscreen(true)
      } else {
        await document.exitFullscreen?.()
        setFullscreen(false)
      }
    } catch {
      setFullscreen(Boolean(document.fullscreenElement))
    }
  }, [])

  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const fit = () => {
      const width = window.innerWidth
      if (width < 480) setScale(0.72)
      else if (width < 768) setScale(0.88)
      else if (width < 1100) setScale(1)
      else setScale(1.15)
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [dossier?.slug])

  const download = () => {
    if (!dossier?.slug) return
    trackDossierEvent(dossier.slug, 'download_click')
    const anchor = document.createElement('a')
    anchor.href = pdfUrl
    anchor.download = `${dossier.slug}.pdf`
    anchor.rel = 'noopener'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    trackDossierEvent(dossier.slug, 'download')
  }

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: dossier.title, url: link })
        return
      }
    } catch {
      /* clipboard fallback */
    }
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt(copy.viewer.share, link)
    }
  }

  if (!dossier?.hasPdf) {
    return (
      <div className="sp-reader-shell is-empty" role="status">
        <p>{copy.dossierEmpty}</p>
      </div>
    )
  }

  return (
    <div className={`sp-reader-shell${fullscreen ? ' is-full' : ''}${ready ? ' is-ready' : ''}`} ref={shellRef}>
      <header className="sp-reader-bar">
        <div className="sp-reader-meta">
          <span className="sp-reader-counter">
            {copy.viewer.page} <strong>{page}</strong> {copy.viewer.of} <strong>{pages || '—'}</strong>
          </span>
        </div>
        <div className="sp-reader-actions" role="toolbar" aria-label={copy.viewer.toolbar}>
          <button type="button" className="sp-tool" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} aria-label={copy.viewer.prev}>
            ‹
          </button>
          <button type="button" className="sp-tool" onClick={() => setPage((value) => Math.min(pages || value, value + 1))} disabled={pages > 0 && page >= pages} aria-label={copy.viewer.next}>
            ›
          </button>
          <span className="sp-tool-sep" aria-hidden="true" />
          <button type="button" className="sp-tool" onClick={() => setScale((value) => Math.max(0.55, Math.round((value - 0.15) * 100) / 100))} aria-label={copy.viewer.zoomOut}>
            −
          </button>
          <button type="button" className="sp-tool is-label" disabled tabIndex={-1}>
            {Math.round(scale * 100)}%
          </button>
          <button type="button" className="sp-tool" onClick={() => setScale((value) => Math.min(2.4, Math.round((value + 0.15) * 100) / 100))} aria-label={copy.viewer.zoomIn}>
            +
          </button>
          <span className="sp-tool-sep" aria-hidden="true" />
          <button type="button" className="sp-tool" onClick={toggleFullscreen}>
            {fullscreen ? copy.viewer.exitFullscreen : copy.viewer.fullscreen}
          </button>
          <button type="button" className="sp-tool" onClick={download}>
            {copy.viewer.download}
          </button>
          <button type="button" className="sp-tool" onClick={share}>
            {copied ? copy.viewer.copied : copy.viewer.share}
          </button>
        </div>
      </header>

      <div className="sp-reader-stage">
        {error ? (
          <p className="sp-reader-error">{copy.viewer.error}</p>
        ) : (
          <Suspense fallback={<p className="sp-reader-loading">{copy.viewer.loading}</p>}>
            <PdfCanvas
              url={pdfUrl}
              page={page}
              scale={scale}
              onPages={(count) => {
                setPages(count)
                setReady(true)
              }}
              onError={() => setError(true)}
            />
          </Suspense>
        )}
      </div>
    </div>
  )
}
