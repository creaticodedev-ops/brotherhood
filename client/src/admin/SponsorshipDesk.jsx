import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useI18n } from '../i18n/I18nProvider'
import { adminApi } from './api'
import { AdmSelect, AdmUpload, CmsSwitch, CmdField, DeskShell } from './FormControls'
import { ChevronIcon } from './icons'
import { ErrorState, LoadingState } from './parts'
import { fill, SPONSORSHIP_COPY } from './sponsorshipCopy'

const slugify = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)

const emptyDossier = () => ({
  title: '',
  slug: '',
  description: '',
  edition: '',
  year: String(new Date().getFullYear()),
  projectName: '',
  status: 'draft',
  coverSrc: '',
  featured: false,
})

export const SponsorshipDesk = ({ canManage }) => {
  const { locale } = useI18n()
  const copy = SPONSORSHIP_COPY[locale] || SPONSORSHIP_COPY.fr
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(null)
  const [dossiers, setDossiers] = useState(null)
  const [editing, setEditing] = useState(null)
  const [share, setShare] = useState(null)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [slugOpen, setSlugOpen] = useState(false)
  const [query, setQuery] = useState('')

  const load = () =>
    adminApi
      .sponsorshipDossiers()
      .then((data) => {
        setDossiers(data.items)
        setError(null)
      })
      .catch(setError)

  useEffect(() => {
    if (canManage) load()
  }, [canManage])

  const flash = (message) => {
    setNotice(message)
    setTimeout(() => setNotice(''), 2500)
  }

  if (!canManage) return <DeskShell title={copy.title} lead={copy.requestsOnly} />
  if (error && !dossiers) return <ErrorState error={error} onRetry={load} />
  if (!dossiers) return <LoadingState label={copy.saving} rows={4} />

  const filtered = query.trim()
    ? dossiers.filter((item) =>
        [item.title, item.slug, item.edition, item.year].some((value) => String(value || '').toLowerCase().includes(query.trim().toLowerCase())),
      )
    : dossiers

  const statusOptions = Object.entries(copy.statuses).map(([value, label]) => ({ value, label }))

  const save = async () => {
    setBusy(true)
    try {
      const body = { ...editing, slug: editing.slug || slugify(editing.title) }
      const { item } = await adminApi.saveSponsorshipDossier(body)
      setDossiers((list) => {
        const rest = (list || []).filter((entry) => entry.id !== item.id)
        return [item, ...rest]
      })
      setEditing(item)
      flash(copy.saved)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const uploadPdf = async (files) => {
    const file = files?.[0]
    if (!file || !editing?.id) return
    setBusy(true)
    setProgress(0)
    try {
      const { item } = await adminApi.uploadSponsorshipPdf(editing.id, file, file.name, (ratio) => setProgress(Math.round(ratio * 100)))
      setEditing(item)
      setDossiers((list) => (list || []).map((entry) => (entry.id === item.id ? item : entry)))
      flash(copy.saved)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const uploadCover = async (files) => {
    const file = files?.[0]
    if (!file) return
    setBusy(true)
    setProgress(0)
    try {
      const data = await adminApi.uploadSponsorshipMedia(file, (ratio) => setProgress(Math.round(ratio * 100)))
      setEditing((prev) => ({ ...prev, coverSrc: data.src }))
      flash(copy.saved)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const openShare = async (id) => {
    try {
      const data = await adminApi.sponsorshipDossierShare(id)
      setShare(data)
      const url = await QRCode.toDataURL(data.url, { margin: 1, width: 220, color: { dark: '#050605', light: '#ffffff' } })
      setQrDataUrl(url)
    } catch (err) {
      setError(err)
    }
  }

  if (editing) {
    const published = editing.status === 'published'
    return (
      <div className="cms-editor mh-cms-editor">
        <header className="cms-editor-head">
          <button type="button" className="adm-link cms-back" onClick={() => setEditing(null)}>
            <ChevronIcon className="cms-chevron is-back" />
            {copy.backList || copy.tabs.dossiers}
          </button>
          <div className="cms-editor-title">
            <p className="kicker">{copy.tabs.dossiers}</p>
            <h1 className="adm-title" dir="auto">
              {editing.id ? editing.title || copy.edit : copy.new}
            </h1>
            <p className="cms-editor-pills">
              <span className={`cms-pill ${published ? 'is-live' : 'is-draft'}`}>{copy.statuses[editing.status] || editing.status}</span>
              {editing.featured ? <span className="cms-pill is-featured">{copy.featured}</span> : null}
              {editing.hasPdf ? <span className="cms-pill">PDF</span> : null}
            </p>
          </div>
        </header>

        {notice ? (
          <p className="adm-banner is-ok" role="status">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p className="adm-banner is-bad" role="alert">
            <span>{error.message || String(error)}</span>
            <button type="button" className="adm-link" onClick={() => setError(null)}>
              ✕
            </button>
          </p>
        ) : null}

        <div className="cms-editor-grid">
          <div className="cms-editor-main">
            <section className="adm-panel cms-section">
              <h2>{copy.fields.title}</h2>
              <div className="cms-fields">
                <CmdField label={copy.fields.title} wide>
                  <input
                    value={editing.title}
                    required
                    onChange={(event) =>
                      setEditing((prev) => ({
                        ...prev,
                        title: event.target.value,
                        slug: prev.id || slugOpen ? prev.slug : slugify(event.target.value),
                      }))
                    }
                  />
                </CmdField>
                <CmdField label={copy.fields.description} wide>
                  <textarea
                    rows={4}
                    value={editing.description || ''}
                    onChange={(event) => setEditing((prev) => ({ ...prev, description: event.target.value }))}
                  />
                </CmdField>
                <CmdField label={copy.fields.edition}>
                  <input value={editing.edition || ''} onChange={(event) => setEditing((prev) => ({ ...prev, edition: event.target.value }))} />
                </CmdField>
                <CmdField label={copy.fields.year}>
                  <input value={editing.year || ''} onChange={(event) => setEditing((prev) => ({ ...prev, year: event.target.value }))} />
                </CmdField>
                <CmdField label={copy.fields.status}>
                  <AdmSelect
                    value={editing.status}
                    options={statusOptions}
                    clearable={false}
                    onChange={(value) => setEditing((prev) => ({ ...prev, status: value || 'draft' }))}
                  />
                </CmdField>
              </div>
              <div className="mh-slug-row">
                <CmsSwitch checked={slugOpen} onChange={setSlugOpen} title={slugOpen ? copy.editSlug : copy.autoSlug} />
                {slugOpen ? (
                  <CmdField label={copy.fields.slug} hint={`/sponsorship/${editing.slug || '…'}`} wide>
                    <input value={editing.slug} dir="ltr" onChange={(event) => setEditing((prev) => ({ ...prev, slug: slugify(event.target.value) }))} required />
                  </CmdField>
                ) : (
                  <p className="cms-field-hint" dir="ltr">
                    /sponsorship/{editing.slug || slugify(editing.title) || '…'}
                  </p>
                )}
              </div>
            </section>

            <section className="adm-panel cms-section">
              <h2>{copy.fields.cover}</h2>
              <div className="sp-cover-row">
                {editing.coverSrc ? <img className="sp-dossier-cover" src={editing.coverSrc} alt="" /> : <div className="sp-dossier-cover is-empty" aria-hidden="true" />}
                <AdmUpload label={copy.uploadCover} accept="image/jpeg,image/png,image/webp" progress={progress} onFiles={uploadCover} hint={copy.coverHint} />
              </div>
            </section>

            <section className="adm-panel cms-section">
              <h2>PDF</h2>
              {editing.id ? (
                <div className="sp-dossier-files">
                  <div className="sp-file-card">
                    <div>
                      <strong>{editing.hasPdf ? copy.pdfReady : copy.pdfMissing}</strong>
                      <small>
                        {editing.hasPdf
                          ? fill(copy.pdfMeta, {
                              v: editing.currentVersion || 1,
                              name: editing.versionHistory?.[0]?.originalName || 'dossier.pdf',
                              kb: Math.round((editing.versionHistory?.[0]?.bytes || 0) / 1024) || '—',
                            })
                          : copy.saveFirst}
                      </small>
                    </div>
                    <div className="desk-sticky-actions">
                      {editing.hasPdf ? (
                        <a className="btn btn-ghost btn-sm" href={`/api/admin/sponsorship/dossiers/${editing.id}/pdf`} target="_blank" rel="noreferrer">
                          {copy.preview}
                        </a>
                      ) : null}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => openShare(editing.id)}>
                        {copy.share}
                      </button>
                    </div>
                  </div>
                  <AdmUpload
                    label={editing.hasPdf ? copy.replacePdf : copy.uploadPdf}
                    accept="application/pdf"
                    progress={progress}
                    onFiles={uploadPdf}
                    hint={copy.pdfHint}
                  />
                  {editing.versionHistory?.length ? (
                    <ul className="sp-version-list">
                      {editing.versionHistory.slice(0, 5).map((entry) => (
                        <li key={entry.version}>
                          <span>v{entry.version}</span>
                          <span>{entry.originalName}</span>
                          <span>{Math.round((entry.bytes || 0) / 1024)} KB</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : (
                <p className="desk-empty">{copy.saveFirst}</p>
              )}
            </section>
          </div>

          <aside className="cms-editor-side">
            <section className="adm-panel cms-section cms-publish">
              <h2>{copy.fields.status}</h2>
              <CmsSwitch
                checked={published}
                onChange={(value) => setEditing((prev) => ({ ...prev, status: value ? 'published' : 'draft' }))}
                title={copy.statuses.published}
                hint={copy.publishHint || copy.lead}
              />
              <CmsSwitch
                checked={Boolean(editing.featured)}
                onChange={(value) => setEditing((prev) => ({ ...prev, featured: value }))}
                title={copy.featured}
              />
              <div className="cms-publish-actions">
                <button type="button" className="btn btn-primary" onClick={save} disabled={busy} aria-busy={busy}>
                  {busy ? copy.saving : copy.save}
                </button>
                {editing.id ? (
                  <button type="button" className="btn" onClick={() => openShare(editing.id)}>
                    {copy.share}
                  </button>
                ) : null}
              </div>
              {editing.id ? (
                <div className="mh-side-links">
                  <a className="adm-link" href={`/sponsorship/${editing.slug}`} target="_blank" rel="noreferrer">
                    {copy.openPublic}
                  </a>
                  <button
                    type="button"
                    className="adm-link cms-delete"
                    onClick={async () => {
                      if (!window.confirm(copy.confirmDelete)) return
                      await adminApi.deleteSponsorshipDossier(editing.id)
                      setDossiers((list) => (list || []).filter((item) => item.id !== editing.id))
                      setEditing(null)
                    }}
                  >
                    {copy.delete}
                  </button>
                </div>
              ) : null}
            </section>
          </aside>
        </div>

        <div className="cms-savebar">
          <span />
          <button type="button" className="btn btn-primary btn-sm" onClick={save} disabled={busy}>
            {busy ? copy.saving : copy.save}
          </button>
        </div>

        {share ? (
          <div className="adm-modal" role="dialog" aria-modal="true" onClick={() => setShare(null)}>
            <div className="adm-modal-card sp-share-card" onClick={(event) => event.stopPropagation()}>
              <h3>{copy.share}</h3>
              <p className="sp-share-url" dir="ltr">
                {share.url}
              </p>
              {qrDataUrl ? <img className="sp-share-qr" src={qrDataUrl} alt={copy.qr} width="220" height="220" /> : null}
              <div className="adm-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    await navigator.clipboard.writeText(share.url)
                    flash(copy.copied)
                  }}
                >
                  {copy.copyLink}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => setShare(null)}>
                  {copy.close}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <DeskShell
      title={copy.title}
      lead={copy.lead}
      notice={notice}
      error={error}
      onDismissError={() => setError(null)}
      actions={
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setEditing(emptyDossier())
            setSlugOpen(false)
          }}
        >
          {copy.new}
        </button>
      }
    >
      <div className="mh-browse">
        <div className="mh-browse-toolbar">
          <input className="desk-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={copy.search} aria-label={copy.search} />
        </div>
        {filtered.length ? (
          <ul className="mh-product-grid">
            {filtered.map((item) => (
              <li key={item.id}>
                <button type="button" className="mh-product-card" onClick={() => setEditing(item)}>
                  <div className="mh-product-thumb">
                    {item.coverSrc ? <img src={item.coverSrc} alt="" /> : <span />}
                  </div>
                  <div className="mh-product-meta">
                    <strong dir="auto">{item.title}</strong>
                    <span>
                      {copy.statuses[item.status] || item.status}
                      {item.hasPdf ? ` · PDF v${item.currentVersion || 1}` : ''}
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="desk-empty mh-empty-cta">
            <p>{copy.empty}</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditing(emptyDossier())
                setSlugOpen(false)
              }}
            >
              {copy.new}
            </button>
          </div>
        )}
      </div>
    </DeskShell>
  )
}
