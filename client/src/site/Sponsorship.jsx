import { useEffect, useMemo, useRef, useState } from 'react'
import { usePinnedProgress, useReveal } from '../landing/hooks'
import { ArrowIcon } from '../landing/ui'
import { loadSponsorship, submitPartnershipRequest } from './api'
import { DossierViewer } from './DossierViewer'
import { A, SocialRow, useCopy, usePageMeta } from './ui'
import './sponsorship.css'

const EMPTY = { impact: [], dossiers: [], projects: [], partners: [], featured: null, settings: {}, shareBase: '' }

const PartnerForm = ({ copy, projects, onDone }) => {
  const [form, setForm] = useState({
    company: '',
    contactName: '',
    email: '',
    phone: '',
    collaborationType: 'sponsorship',
    projectInterest: '',
    message: '',
    website: '',
  })
  const [fields, setFields] = useState({})
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }))

  const submit = async (event) => {
    event.preventDefault()
    setStatus('sending')
    setError('')
    setFields({})
    try {
      await submitPartnershipRequest(form)
      setStatus('ok')
      setForm({ company: '', contactName: '', email: '', phone: '', collaborationType: 'sponsorship', projectInterest: '', message: '', website: '' })
      onDone?.()
    } catch (err) {
      setStatus('error')
      setFields(err.fields || {})
      setError(err.status === 429 ? copy.errors.rate : copy.errors.fail)
    }
  }

  if (status === 'ok') {
    return (
      <p className="sp-form-success" role="status">
        {copy.form.success}
      </p>
    )
  }

  const fieldError = (key) => {
    if (!fields[key]) return null
    return <span className="sp-field-error">{fields[key] === 'invalid' ? copy.errors.invalid : copy.errors.required}</span>
  }

  return (
    <form className="sp-form bh-form" onSubmit={submit} noValidate>
      <label className="bh-field">
        <span>{copy.form.company}</span>
        <input name="company" value={form.company} onChange={set('company')} autoComplete="organization" required />
        {fieldError('company')}
      </label>
      <label className="bh-field">
        <span>{copy.form.contactName}</span>
        <input name="contactName" value={form.contactName} onChange={set('contactName')} autoComplete="name" required />
        {fieldError('contactName')}
      </label>
      <label className="bh-field">
        <span>{copy.form.email}</span>
        <input name="email" type="email" value={form.email} onChange={set('email')} autoComplete="email" required />
        {fieldError('email')}
      </label>
      <label className="bh-field">
        <span>{copy.form.phone}</span>
        <input name="phone" type="tel" value={form.phone} onChange={set('phone')} autoComplete="tel" />
      </label>
      <label className="bh-field">
        <span>{copy.form.collaborationType}</span>
        <select name="collaborationType" value={form.collaborationType} onChange={set('collaborationType')}>
          {Object.entries(copy.form.types).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="bh-field">
        <span>{copy.form.projectInterest}</span>
        <select name="projectInterest" value={form.projectInterest} onChange={set('projectInterest')}>
          <option value="">—</option>
          {projects.map((project) => (
            <option key={project.id} value={project.title}>
              {project.title}
            </option>
          ))}
        </select>
      </label>
      <label className="bh-field is-full">
        <span>{copy.form.message}</span>
        <textarea name="message" rows={5} value={form.message} onChange={set('message')} required />
        {fieldError('message')}
      </label>
      <label className="sp-honeypot" aria-hidden="true">
        <span>Website</span>
        <input name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set('website')} />
      </label>
      {error ? (
        <p className="sp-form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-solid" disabled={status === 'sending'}>
        {status === 'sending' ? copy.form.sending : copy.form.submit}
      </button>
    </form>
  )
}

export const Sponsorship = ({ focusSlug = null }) => {
  const { pack, locale } = useCopy()
  const copy = pack.sponsorship
  const openRef = useRef(null)
  const [progress, setProgress] = useState(0)
  const [data, setData] = useState(EMPTY)
  const [loading, setLoading] = useState(true)
  const [year, setYear] = useState('')
  const [project, setProject] = useState('')
  const [edition, setEdition] = useState('')
  const [activeSlug, setActiveSlug] = useState(focusSlug)

  usePageMeta(copy.metaTitle, copy.metaDescription, focusSlug ? `/sponsorship/dossiers/${focusSlug}` : '/sponsorship')
  usePinnedProgress(openRef, setProgress)
  useReveal(`${locale}:sponsorship:${data.featured?.slug || 'empty'}`)

  useEffect(() => {
    let alive = true
    loadSponsorship()
      .then((payload) => {
        if (alive) {
          setData(payload)
          setLoading(false)
        }
      })
      .catch(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (focusSlug) setActiveSlug(focusSlug)
  }, [focusSlug])

  useEffect(() => {
    if (!focusSlug || loading) return
    const node = document.getElementById('dossier')
    node?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [focusSlug, loading])

  const featured = useMemo(() => {
    if (activeSlug) return data.dossiers.find((item) => item.slug === activeSlug) || data.featured
    return data.featured
  }, [data, activeSlug])

  const years = useMemo(() => [...new Set(data.dossiers.map((item) => item.year).filter(Boolean))].sort().reverse(), [data.dossiers])
  const projects = useMemo(() => [...new Set(data.dossiers.map((item) => item.projectName).filter(Boolean))].sort(), [data.dossiers])
  const editions = useMemo(() => [...new Set(data.dossiers.map((item) => item.edition).filter(Boolean))].sort(), [data.dossiers])

  const archive = data.dossiers.filter((item) => {
    if (year && item.year !== year) return false
    if (project && item.projectName !== project) return false
    if (edition && item.edition !== edition) return false
    return true
  })

  const heroImage = data.settings?.heroImage || '/media/warmth-group.jpg'
  const metricLabel = (id) => copy.metrics[id] || id

  return (
    <article className="sp">
      <header className="sp-hero" ref={openRef}>
        <div className="sp-hero-stage" style={{ '--p': progress }}>
          <img className="sp-hero-photo" src={heroImage} alt="" />
          <img className="sp-hero-photo is-next" src="/media/mountain-aid.jpg" alt="" />
          <div className="sp-hero-shade" />
          <div className="container sp-hero-copy">
            <p className="kicker">{copy.heroKicker}</p>
            <h1 className="page-title sp-hero-title">{copy.heroTitle}</h1>
            <p className="sp-hero-lead">{copy.heroLead}</p>
            <div className="sp-hero-actions">
              <a className="btn btn-solid" href="#dossier">
                {copy.ctaDossier}
              </a>
              <a className="btn btn-ghost" href="#partner">
                {copy.ctaPartner}
              </a>
            </div>
            <img className="sp-hero-lockup" src="/media/caravane-8-lockup.png" alt="Caravane — قافلة الدفء" />
          </div>
          <a className="hero-scroll" href="#about">
            {copy.scroll}
            <i />
          </a>
        </div>
      </header>

      <section className="sp-section is-light" id="about">
        <div className="container sp-about">
          <div data-reveal>
            <p className="kicker">{copy.aboutKicker}</p>
            <h2 className="h2">{copy.aboutTitle}</h2>
            <p className="sp-founded">{copy.aboutFounded}</p>
            {copy.about.map((paragraph) => (
              <p key={paragraph.slice(0, 28)}>{paragraph}</p>
            ))}
          </div>
          <figure className="sp-about-still" data-reveal>
            <img src="/media/clinic-group.jpg" alt="" />
          </figure>
        </div>
      </section>

      <section className="sp-section" id="impact">
        <div className="container">
          <div className="sp-section-head" data-reveal>
            <p className="kicker">{copy.impactKicker}</p>
            <h2 className="h2">{copy.impactTitle}</h2>
            <p className="lead">{copy.impactLead}</p>
          </div>
          {loading ? (
            <div className="sp-impact-grid" aria-hidden="true">
              {[0, 1, 2, 3].map((n) => (
                <div key={n} className="sp-impact-ghost" />
              ))}
            </div>
          ) : data.impact.length ? (
            <ul className="sp-impact-grid">
              {data.impact.map((metric, index) => (
                <li key={metric.id} data-reveal style={{ '--d': index }}>
                  <strong>{metric.value}</strong>
                  <span>{metricLabel(metric.id)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>

      <section className="sp-section is-light" id="opportunities">
        <div className="container">
          <div className="sp-section-head" data-reveal>
            <p className="kicker">{copy.opportunitiesKicker}</p>
            <h2 className="h2">{copy.opportunitiesTitle}</h2>
            <p className="lead">{copy.opportunitiesLead}</p>
          </div>
          {!data.projects.length ? (
            <p className="sp-empty" data-reveal>
              {copy.opportunitiesEmpty}
            </p>
          ) : (
            <div className="sp-exhibit">
              {data.projects.map((item, index) => (
                <article key={item.id} className={`sp-exhibit-row${index % 2 ? ' is-flip' : ''}`} data-reveal>
                  <figure className="sp-exhibit-media">
                    <img src={item.coverSrc || '/media/warmth-group.jpg'} alt="" />
                  </figure>
                  <div className="sp-exhibit-copy">
                    <p className="kicker">
                      {item.edition || item.year}
                      {item.sponsorshipStatus ? <span className="sp-status">{copy.status[item.sponsorshipStatus] || item.sponsorshipStatus}</span> : null}
                    </p>
                    <h3>{item.title}</h3>
                    {item.description ? <p>{item.description}</p> : null}
                    {(item.dateLabel || item.location) && (
                      <p className="sp-meta">
                        {[item.dateLabel, item.location].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {item.objectives?.length ? (
                      <div className="sp-objectives">
                        <p className="sp-objectives-label">{copy.objectives}</p>
                        <ul>
                          {item.objectives.map((objective) => (
                            <li key={objective}>{objective}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {item.dossierSlug ? (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => {
                          setActiveSlug(item.dossierSlug)
                          document.getElementById('dossier')?.scrollIntoView({ behavior: 'smooth' })
                        }}
                      >
                        {copy.viewDossier}
                        <ArrowIcon />
                      </button>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="sp-section" id="dossier">
        <div className="container">
          <div className="sp-section-head" data-reveal>
            <p className="kicker">{copy.dossierKicker}</p>
            <h2 className="h2">{copy.dossierTitle}</h2>
            <p className="lead">{copy.dossierLead}</p>
          </div>
          {featured ? (
            <DossierViewer dossier={featured} copy={copy} shareBase={data.shareBase} autoOpen={Boolean(focusSlug && featured.slug === focusSlug)} />
          ) : (
            <p className="sp-empty" data-reveal>
              {copy.dossierEmpty}
            </p>
          )}
        </div>
      </section>

      <section className="sp-section is-light" id="archive">
        <div className="container">
          <div className="sp-section-head" data-reveal>
            <p className="kicker">{copy.archiveKicker}</p>
            <h2 className="h2">{copy.archiveTitle}</h2>
            <p className="lead">{copy.archiveLead}</p>
          </div>
          <div className="sp-filters" data-reveal>
            <label>
              <span>{copy.filterYear}</span>
              <select value={year} onChange={(event) => setYear(event.target.value)}>
                <option value="">{copy.filterAll}</option>
                {years.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{copy.filterProject}</span>
              <select value={project} onChange={(event) => setProject(event.target.value)}>
                <option value="">{copy.filterAll}</option>
                {projects.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{copy.filterEdition}</span>
              <select value={edition} onChange={(event) => setEdition(event.target.value)}>
                <option value="">{copy.filterAll}</option>
                {editions.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!archive.length ? (
            <p className="sp-empty" data-reveal>
              {copy.archiveEmpty}
            </p>
          ) : (
            <ul className="sp-archive">
              {archive.map((item, index) => (
                <li key={item.id} data-reveal style={{ '--d': index }}>
                  <button
                    type="button"
                    className="sp-archive-item"
                    onClick={() => {
                      setActiveSlug(item.slug)
                      document.getElementById('dossier')?.scrollIntoView({ behavior: 'smooth' })
                    }}
                  >
                    <span className="sp-archive-year">{item.year || '—'}</span>
                    <span className="sp-archive-body">
                      <strong>{item.title}</strong>
                      <small>{[item.projectName, item.edition].filter(Boolean).join(' · ')}</small>
                    </span>
                    <ArrowIcon />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="sp-section" id="benefits">
        <div className="container">
          <div className="sp-section-head" data-reveal>
            <p className="kicker">{copy.benefitsKicker}</p>
            <h2 className="h2">{copy.benefitsTitle}</h2>
            <p className="lead">{copy.benefitsLead}</p>
          </div>
          <ol className="sp-benefits">
            {copy.benefits.map((item, index) => (
              <li key={item.title} data-reveal style={{ '--d': index }}>
                <span className="sp-benefits-index">{String(index + 1).padStart(2, '0')}</span>
                <div>
                  <h3>{item.title}</h3>
                  <p>{item.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {data.partners?.length ? (
        <section className="sp-section is-light" id="partners">
          <div className="container">
            <div className="sp-section-head" data-reveal>
              <p className="kicker">{copy.partnersKicker}</p>
              <h2 className="h2">{copy.partnersTitle}</h2>
            </div>
            <ul className="sp-partners">
              {data.partners.map((partner) => (
                <li key={partner.id} data-reveal>
                  {partner.logoSrc ? <img src={partner.logoSrc} alt={partner.name} /> : <span>{partner.name}</span>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <section className="sp-section" id="partner">
        <div className="container sp-partner">
          <div data-reveal>
            <p className="kicker">{copy.partnerKicker}</p>
            <h2 className="h2">{copy.partnerTitle}</h2>
            <p className="lead">{copy.partnerLead}</p>
            {data.settings?.contactEmail ? (
              <p className="sp-email">
                {copy.emailCta}{' '}
                <a href={`mailto:${data.settings.contactEmail}`}>{data.settings.contactEmail}</a>
              </p>
            ) : null}
            <SocialRow pack={pack.social} />
          </div>
          <div data-reveal>
            <PartnerForm copy={copy} projects={data.projects} />
          </div>
        </div>
      </section>

      <section className="sp-section is-light sp-close">
        <div className="container" data-reveal>
          <h2 className="h2">{copy.heroTitle}</h2>
          <div className="sp-hero-actions">
            <a className="btn btn-solid" href="#dossier">
              {copy.ctaDossier}
            </a>
            <A href="/about" className="btn btn-ghost">
              {pack.nav.about}
            </A>
          </div>
        </div>
      </section>
    </article>
  )
}

export default Sponsorship
