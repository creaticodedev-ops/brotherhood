import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { trackDossierEvent } from './api'

const PdfCanvas = lazy(() => import('./PdfCanvas').then((module) => ({ default: module.PdfCanvas })))

export const DossierViewer = ({ dossier, copy, shareBase, onClose, autoOpen = false }) => {
  const [open, setOpen] = useState(autoOpen)
  const [page, setPage] = useState(1)
  const [pages, setPages] = useState(0)
  const [scale, setScale] = useState(1.1)
  const [fullscreen, setFullscreen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState(false)
  const shellRef = useRef(null)
  const tracked = useRef(false)

  const pdfUrl = dossier?.slug ? `/api/sponsorship/dossiers/${encodeURIComponent(dossier.slug)}/pdf` : ''
  const shareUrl = `${shareBase || `${window.location.origin}/sponsorship`}/dossiers/${dossier?.slug || ''}`

  useEffect(() => {
    if (!open || !dossier?.slug || tracked.current) return
    tracked.current = true
    trackDossierEvent(dossier.slug, 'view')
  }, [open, dossier?.slug])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') {
        if (document.fullscreenElement) document.exitFullscreen?.()
        else {
          setOpen(false)
          onClose?.()
        }
      }
      if (event.key === 'ArrowRight') setPage((value) => Math.min(pages || value, value + 1))
      if (event.key === 'ArrowLeft') setPage((value) => Math.max(1, value - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, pages, onClose])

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

  const download = () => {
    if (!dossier?.slug) return
    trackDossierEvent(dossier.slug, 'download_click')
    const link = document.createElement('a')
    link.href = pdfUrl
    link.download = `${dossier.slug}.pdf`
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
    trackDossierEvent(dossier.slug, 'download')
  }

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: dossier.title, url: shareUrl })
        return
      }
    } catch {
      /* fall through to clipboard */
    }
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt(copy.share, shareUrl)
    }
  }

  if (!dossier?.hasPdf) {
    return (
      <div className="sp-dossier-empty" data-reveal>
        <p>{copy.dossierEmpty}</p>
      </div>
    )
  }

  return (
    <div className="sp-dossier-stage" data-reveal>
      <figure className="sp-dossier-cover">
        {dossier.coverSrc ? <img src={dossier.coverSrc} alt="" /> : <img src="/media/caravane-8-lockup.png" alt="" />}
        <figcaption>
          <p className="kicker">{dossier.edition || dossier.year}</p>
          <h3>{dossier.title}</h3>
          {dossier.description ? <p>{dossier.description}</p> : null}
          <button type="button" className="btn btn-solid" onClick={() => setOpen(true)}>
            {copy.openReader}
          </button>
        </figcaption>
      </figure>

      {open ? (
        <div className={`sp-reader${fullscreen ? ' is-full' : ''}`} ref={shellRef} role="dialog" aria-modal="true" aria-label={dossier.title}>
          <header className="sp-reader-bar">
            <div className="sp-reader-meta">
              <strong>{dossier.title}</strong>
              <span>
                {copy.viewer.page} {page} {copy.viewer.of} {pages || '—'}
              </span>
            </div>
            <div className="sp-reader-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} aria-label={copy.viewer.prev}>
                ‹
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPage((value) => Math.min(pages || value, value + 1))} disabled={pages > 0 && page >= pages} aria-label={copy.viewer.next}>
                ›
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setScale((value) => Math.max(0.6, Math.round((value - 0.15) * 100) / 100))} aria-label={copy.viewer.zoomOut}>
                −
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setScale((value) => Math.min(2.4, Math.round((value + 0.15) * 100) / 100))} aria-label={copy.viewer.zoomIn}>
                +
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={toggleFullscreen}>
                {fullscreen ? copy.viewer.exitFullscreen : copy.viewer.fullscreen}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={download}>
                {copy.viewer.download}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={share}>
                {copied ? copy.viewer.copied : copy.viewer.share}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setOpen(false)
                  onClose?.()
                }}
                aria-label={copy.viewer.close}
              >
                ✕
              </button>
            </div>
          </header>
          <div className="sp-reader-body">
            {error ? (
              <p className="sp-reader-error">{copy.viewer.error}</p>
            ) : (
              <Suspense fallback={<p className="sp-reader-loading">{copy.viewer.loading}</p>}>
                <PdfCanvas
                  url={pdfUrl}
                  page={page}
                  scale={scale}
                  onPages={setPages}
                  onError={() => setError(true)}
                />
              </Suspense>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
