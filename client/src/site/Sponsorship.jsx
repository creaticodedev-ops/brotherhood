import { useEffect, useState } from 'react'
import { useReveal } from '../landing/hooks'
import { Logo } from '../landing/ui'
import { loadSponsorship, loadSponsorshipDossier } from './api'
import { DossierViewer } from './DossierViewer'
import { A, go, useCopy, usePageMeta } from './ui'
import './sponsorship.css'

export const Sponsorship = ({ focusSlug = null }) => {
  const { pack, locale } = useCopy()
  const copy = pack.sponsorship
  const [dossier, setDossier] = useState(null)
  const [siblings, setSiblings] = useState([])
  const [shareUrl, setShareUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)

  const path = focusSlug ? `/sponsorship/${focusSlug}` : '/sponsorship'
  usePageMeta(
    dossier ? `${dossier.title} — The Brotherhood` : copy.metaTitle,
    dossier?.description || copy.metaDescription,
    path,
  )
  useReveal(`${locale}:sp:${dossier?.slug || 'loading'}`)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setMissing(false)

    const run = async () => {
      try {
        if (focusSlug) {
          const data = await loadSponsorshipDossier(focusSlug)
          if (!alive) return
          if (!data.dossier) {
            setMissing(true)
            setDossier(null)
            setSiblings([])
          } else {
            setDossier(data.dossier)
            setSiblings(data.dossiers || [])
            setShareUrl(data.shareUrl || `${window.location.origin}/sponsorship/${data.dossier.slug}`)
          }
        } else {
          const data = await loadSponsorship()
          if (!alive) return
          const featured = data.featured
          if (!featured) {
            setMissing(true)
            setDossier(null)
            setSiblings(data.dossiers || [])
          } else {
            setDossier(featured)
            setSiblings(data.dossiers || [])
            setShareUrl(`${data.shareBase || `${window.location.origin}/sponsorship`}/${featured.slug}`)
            if (window.location.pathname === '/sponsorship' || window.location.pathname === '/sponsorship/') {
              window.history.replaceState(null, '', `/sponsorship/${featured.slug}`)
            }
          }
        }
      } catch {
        if (alive) setMissing(true)
      } finally {
        if (alive) setLoading(false)
      }
    }

    run()
    return () => {
      alive = false
    }
  }, [focusSlug])

  return (
    <article className="sp-mag">
      <header className="sp-mag-head">
        <div className="container sp-mag-brand">
          <A href="/" className="sp-mag-logo" aria-label="The Brotherhood">
            <Logo eager />
          </A>
          <p className="sp-mag-kicker">{copy.heroKicker}</p>
        </div>

        <div className="container sp-mag-intro" data-reveal>
          {loading ? (
            <div className="sp-mag-skeleton" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          ) : missing || !dossier ? (
            <div className="sp-mag-empty">
              <h1 className="page-title">{copy.dossierEmpty}</h1>
              <p>{copy.metaDescription}</p>
              <A href="/" className="btn btn-ghost">
                {pack.notFound.back}
              </A>
            </div>
          ) : (
            <>
              <p className="kicker">{[dossier.edition, dossier.year].filter(Boolean).join(' · ') || copy.heroKicker}</p>
              <h1 className="page-title sp-mag-title">{dossier.title}</h1>
              {dossier.description ? <p className="sp-mag-lead">{dossier.description}</p> : <p className="sp-mag-lead">{copy.heroLead}</p>}
            </>
          )}
        </div>
      </header>

      {!loading && dossier ? (
        <section className="sp-mag-reader" aria-label={dossier.title}>
          <div className="container sp-mag-reader-frame" data-reveal>
            <DossierViewer dossier={dossier} copy={copy} shareUrl={shareUrl} />
          </div>
        </section>
      ) : null}

      {!loading && siblings.length > 1 ? (
        <nav className="sp-mag-editions container" aria-label={copy.archiveTitle} data-reveal>
          <p className="kicker">{copy.archiveKicker}</p>
          <ul>
            {siblings.map((item) => (
              <li key={item.slug}>
                <a
                  href={`/sponsorship/${item.slug}`}
                  className={dossier?.slug === item.slug ? 'is-on' : undefined}
                  aria-current={dossier?.slug === item.slug ? 'page' : undefined}
                  onClick={(event) => {
                    event.preventDefault()
                    go(`/sponsorship/${item.slug}`)
                  }}
                >
                  <strong>{item.title}</strong>
                  <span>{[item.edition, item.year].filter(Boolean).join(' · ')}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </article>
  )
}

export default Sponsorship
