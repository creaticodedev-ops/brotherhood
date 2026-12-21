import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { adminApi } from './api'
import { ErrorState, LoadingState } from './parts'
import { fill, SPONSORSHIP_COPY } from './sponsorshipCopy'
import QRCode from 'qrcode'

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

const Field = ({ label, children }) => (
  <label className="adm-field">
    <span>{label}</span>
    {children}
  </label>
)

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

  if (!canManage) {
    return (
      <section className="adm-view">
        <header className="adm-view-head">
          <h1>{copy.title}</h1>
          <p className="adm-lead">{copy.requestsOnly}</p>
        </header>
      </section>
    )
  }

  if (error && !dossiers) return <ErrorState error={error} onRetry={load} />
  if (!dossiers) return <LoadingState label={copy.saving} rows={4} />

  const save = async (event) => {
    event.preventDefault()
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

  const uploadPdf = async (file) => {
    if (!editing?.id) return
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

  const uploadCover = async (file) => {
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

  return (
    <section className="adm-view">
      <header className="adm-view-head">
        <div>
          <h1>{copy.title}</h1>
          <p className="adm-lead">{copy.lead}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditing(emptyDossier())}>
          {copy.new}
        </button>
      </header>

      {notice ? (
        <p className="adm-banner is-ok" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="adm-banner is-bad" role="alert">
          {error.message || 'Error'}
          <button type="button" className="adm-link" onClick={() => setError(null)}>
            ✕
          </button>
        </p>
      ) : null}

      <div className="adm-split">
        <div className="adm-panel">
          <div className="adm-panel-head">
            <h2>{copy.tabs.dossiers}</h2>
          </div>
          <ul className="adm-list">
            {dossiers.map((item) => (
              <li key={item.id}>
                <button type="button" className={`adm-list-btn${editing?.id === item.id ? ' is-on' : ''}`} onClick={() => setEditing(item)}>
                  <strong>{item.title}</strong>
                  <small>
                    {copy.statuses[item.status]} · /sponsorship/{item.slug}
                    {item.hasPdf ? ` · v${item.currentVersion || 1}` : ''}
                    {item.featured ? ` · ${copy.featured}` : ''}
                  </small>
                </button>
              </li>
            ))}
            {!dossiers.length ? <li className="adm-empty">{copy.empty}</li> : null}
          </ul>
        </div>

        {editing ? (
          <form className="adm-panel" onSubmit={save}>
            <Field label={copy.fields.title}>
              <input
                value={editing.title}
                onChange={(event) =>
                  setEditing((prev) => ({
                    ...prev,
                    title: event.target.value,
                    slug: prev.id ? prev.slug : slugify(event.target.value),
                  }))
                }
                required
              />
            </Field>
            <Field label={copy.fields.slug}>
              <input value={editing.slug} onChange={(event) => setEditing((prev) => ({ ...prev, slug: slugify(event.target.value) }))} required />
            </Field>
            <Field label={copy.fields.edition}>
              <input value={editing.edition || ''} onChange={(event) => setEditing((prev) => ({ ...prev, edition: event.target.value }))} />
            </Field>
            <Field label={copy.fields.year}>
              <input value={editing.year || ''} onChange={(event) => setEditing((prev) => ({ ...prev, year: event.target.value }))} />
            </Field>
            <Field label={copy.fields.description}>
              <textarea rows={5} value={editing.description || ''} onChange={(event) => setEditing((prev) => ({ ...prev, description: event.target.value }))} />
            </Field>
            <Field label={copy.fields.status}>
              <select value={editing.status} onChange={(event) => setEditing((prev) => ({ ...prev, status: event.target.value }))}>
                {Object.entries(copy.statuses).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <label className="adm-check">
              <input type="checkbox" checked={Boolean(editing.featured)} onChange={(event) => setEditing((prev) => ({ ...prev, featured: event.target.checked }))} />
              <span>{copy.featured}</span>
            </label>

            {editing.coverSrc ? <img className="adm-thumb" src={editing.coverSrc} alt="" /> : null}
            <label className="btn btn-ghost btn-sm">
              {copy.uploadCover}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) uploadCover(file)
                  event.target.value = ''
                }}
              />
            </label>

            {editing.id ? (
              <>
                <label className="btn btn-ghost btn-sm">
                  {editing.hasPdf ? copy.replacePdf : copy.uploadPdf}
                  <input
                    type="file"
                    accept="application/pdf"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (file) uploadPdf(file)
                      event.target.value = ''
                    }}
                  />
                </label>
                {progress != null ? <p className="adm-muted">{fill(copy.progress, { n: progress })}</p> : null}
                {editing.hasPdf ? (
                  <a className="btn btn-ghost btn-sm" href={`/api/admin/sponsorship/dossiers/${editing.id}/pdf`} target="_blank" rel="noreferrer">
                    {copy.preview}
                  </a>
                ) : null}
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => openShare(editing.id)}>
                  {copy.share}
                </button>
              </>
            ) : (
              <p className="adm-muted">{copy.saveFirst || 'Save the dossier first, then upload the PDF.'}</p>
            )}

            {editing.versionHistory?.length ? (
              <div className="adm-muted">
                {editing.versionHistory.slice(0, 6).map((entry) => (
                  <p key={entry.version}>
                    v{entry.version} · {entry.originalName} · {Math.round((entry.bytes || 0) / 1024)} KB
                  </p>
                ))}
              </div>
            ) : null}

            <div className="adm-actions">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? copy.saving : copy.save}
              </button>
              {editing.id ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={async () => {
                    if (!window.confirm(copy.confirmDelete)) return
                    await adminApi.deleteSponsorshipDossier(editing.id)
                    setDossiers((list) => (list || []).filter((item) => item.id !== editing.id))
                    setEditing(null)
                  }}
                >
                  {copy.delete}
                </button>
              ) : null}
            </div>
          </form>
        ) : null}
      </div>

      {share ? (
        <div className="adm-modal" role="dialog" aria-modal="true">
          <div className="adm-modal-card">
            <h3>{copy.share}</h3>
            <p dir="ltr">{share.url}</p>
            {qrDataUrl ? <img src={qrDataUrl} alt={copy.qr} width="220" height="220" /> : null}
            <div className="adm-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  await navigator.clipboard.writeText(share.url)
                  flash(copy.copied)
                }}
              >
                {copy.copied}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShare(null)}>
                ✕
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
