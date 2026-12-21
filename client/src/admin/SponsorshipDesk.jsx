import { useEffect, useMemo, useState } from 'react'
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

const emptyProject = () => ({
  title: '',
  slug: '',
  edition: '',
  description: '',
  objectives: '',
  dateLabel: '',
  location: '',
  sponsorshipStatus: 'open',
  coverSrc: '',
  dossierSlug: '',
  published: false,
  year: String(new Date().getFullYear()),
})

const emptyPartner = () => ({
  name: '',
  logoSrc: '',
  type: 'corporate',
  website: '',
  visible: false,
  history: '',
})

const Field = ({ label, children }) => (
  <label className="adm-field">
    <span>{label}</span>
    {children}
  </label>
)

const UploadBar = ({ progress, label }) =>
  progress == null ? null : (
    <p className="adm-muted" role="status">
      {label}
    </p>
  )

export const SponsorshipDesk = ({ canManage, intent = null }) => {
  const { locale } = useI18n()
  const copy = SPONSORSHIP_COPY[locale] || SPONSORSHIP_COPY.fr
  const [tab, setTab] = useState(() => (canManage ? intent?.tab || 'dossiers' : 'requests'))
  const [error, setError] = useState(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(null)

  const [dossiers, setDossiers] = useState(null)
  const [projects, setProjects] = useState(null)
  const [partners, setPartners] = useState(null)
  const [requests, setRequests] = useState(null)
  const [analytics, setAnalytics] = useState(null)
  const [settings, setSettings] = useState(null)
  const [summary, setSummary] = useState(null)

  const [editingDossier, setEditingDossier] = useState(null)
  const [editingProject, setEditingProject] = useState(null)
  const [editingPartner, setEditingPartner] = useState(null)
  const [activeRequest, setActiveRequest] = useState(null)
  const [requestFilter, setRequestFilter] = useState('')
  const [share, setShare] = useState(null)
  const [qrDataUrl, setQrDataUrl] = useState('')

  const loadRequests = () =>
    adminApi
      .sponsorshipRequests(requestFilter || undefined)
      .then((data) => {
        setRequests(data)
        setError(null)
      })
      .catch(setError)

  const loadManage = async () => {
    if (!canManage) return loadRequests()
    try {
      const [d, p, partnersData, settingsData, summaryData] = await Promise.all([
        adminApi.sponsorshipDossiers(),
        adminApi.sponsorshipProjects(),
        adminApi.sponsorshipPartners(),
        adminApi.sponsorshipSettings(),
        adminApi.sponsorshipSummary(),
      ])
      setDossiers(d.items)
      setProjects(p.items)
      setPartners(partnersData.items)
      setSettings(settingsData.settings)
      setSummary(summaryData)
      setError(null)
      await loadRequests()
    } catch (err) {
      setError(err)
    }
  }

  useEffect(() => {
    void loadManage()
    // Initial / permission-gated load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage])

  useEffect(() => {
    void loadRequests()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestFilter])

  useEffect(() => {
    if (tab !== 'analytics' || !canManage) return
    adminApi.sponsorshipAnalytics().then(setAnalytics).catch(() => setAnalytics(null))
  }, [tab, canManage])

  useEffect(() => {
    if (intent?.requestId && requests?.items) {
      const found = requests.items.find((item) => item.id === intent.requestId)
      if (found) {
        setTab('requests')
        setActiveRequest(found)
      }
    }
  }, [intent, requests])

  const flash = (message) => {
    setNotice(message)
    setTimeout(() => setNotice(''), 2500)
  }

  const uploadImage = async (file, onDone) => {
    setBusy(true)
    setProgress(0)
    try {
      const data = await adminApi.uploadSponsorshipMedia(file, (ratio) => setProgress(Math.round(ratio * 100)))
      onDone(data.src)
      flash(copy.saved)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const saveDossier = async (event) => {
    event.preventDefault()
    setBusy(true)
    try {
      const body = {
        ...editingDossier,
        slug: editingDossier.slug || slugify(editingDossier.title),
      }
      const { item } = await adminApi.saveSponsorshipDossier(body)
      setDossiers((list) => {
        const rest = (list || []).filter((entry) => entry.id !== item.id)
        return [item, ...rest]
      })
      setEditingDossier(item)
      flash(copy.saved)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const uploadPdf = async (file) => {
    if (!editingDossier?.id) return
    setBusy(true)
    setProgress(0)
    try {
      const { item } = await adminApi.uploadSponsorshipPdf(editingDossier.id, file, file.name, (ratio) => setProgress(Math.round(ratio * 100)))
      setEditingDossier(item)
      setDossiers((list) => (list || []).map((entry) => (entry.id === item.id ? item : entry)))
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

  const tabs = useMemo(() => {
    const all = ['dossiers', 'projects', 'partners', 'requests', 'analytics', 'settings']
    return canManage ? all : ['requests']
  }, [canManage])

  if (error && !dossiers && !requests) return <ErrorState error={error} onRetry={loadManage} />
  if (canManage && !dossiers) return <LoadingState label={copy.saving} rows={4} />
  if (!canManage && !requests) return <LoadingState label={copy.saving} rows={3} />

  return (
    <section className="adm-view">
      <header className="adm-view-head">
        <div>
          <h1>{copy.title}</h1>
          <p className="adm-lead">{copy.lead}</p>
          {!canManage ? <p className="adm-muted">{copy.requestsOnly}</p> : null}
        </div>
        {summary?.counts?.requestsNew ? <span className="adm-count is-alert">{summary.counts.requestsNew}</span> : null}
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

      <div className="adm-tabs" role="tablist">
        {tabs.map((key) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}>
            {copy.tabs[key]}
            {key === 'requests' && requests?.newCount ? <span className="adm-count">{requests.newCount}</span> : null}
          </button>
        ))}
      </div>

      {tab === 'dossiers' && canManage ? (
        <div className="adm-split">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <h2>{copy.tabs.dossiers}</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditingDossier(emptyDossier())}>
                {copy.new}
              </button>
            </div>
            <ul className="adm-list">
              {(dossiers || []).map((item) => (
                <li key={item.id}>
                  <button type="button" className={`adm-list-btn${editingDossier?.id === item.id ? ' is-on' : ''}`} onClick={() => setEditingDossier(item)}>
                    <strong>{item.title}</strong>
                    <small>
                      {copy.statuses[item.status]} · v{item.currentVersion || 0}
                      {item.featured ? ` · ${copy.featured}` : ''}
                    </small>
                  </button>
                </li>
              ))}
              {!dossiers?.length ? <li className="adm-empty">{copy.empty}</li> : null}
            </ul>
          </div>
          {editingDossier ? (
            <form className="adm-panel" onSubmit={saveDossier}>
              <Field label={copy.fields.title}>
                <input
                  value={editingDossier.title}
                  onChange={(event) =>
                    setEditingDossier((prev) => ({
                      ...prev,
                      title: event.target.value,
                      slug: prev.id ? prev.slug : slugify(event.target.value),
                    }))
                  }
                  required
                />
              </Field>
              <Field label={copy.fields.slug}>
                <input value={editingDossier.slug} onChange={(event) => setEditingDossier((prev) => ({ ...prev, slug: slugify(event.target.value) }))} required />
              </Field>
              <Field label={copy.fields.description}>
                <textarea rows={4} value={editingDossier.description || ''} onChange={(event) => setEditingDossier((prev) => ({ ...prev, description: event.target.value }))} />
              </Field>
              <div className="adm-grid-2">
                <Field label={copy.fields.edition}>
                  <input value={editingDossier.edition || ''} onChange={(event) => setEditingDossier((prev) => ({ ...prev, edition: event.target.value }))} />
                </Field>
                <Field label={copy.fields.year}>
                  <input value={editingDossier.year || ''} onChange={(event) => setEditingDossier((prev) => ({ ...prev, year: event.target.value }))} />
                </Field>
              </div>
              <Field label={copy.fields.projectName}>
                <input value={editingDossier.projectName || ''} onChange={(event) => setEditingDossier((prev) => ({ ...prev, projectName: event.target.value }))} />
              </Field>
              <Field label={copy.fields.status}>
                <select value={editingDossier.status} onChange={(event) => setEditingDossier((prev) => ({ ...prev, status: event.target.value }))}>
                  {Object.entries(copy.statuses).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="adm-check">
                <input type="checkbox" checked={Boolean(editingDossier.featured)} onChange={(event) => setEditingDossier((prev) => ({ ...prev, featured: event.target.checked }))} />
                <span>{copy.featured}</span>
              </label>
              {editingDossier.coverSrc ? <img className="adm-thumb" src={editingDossier.coverSrc} alt="" /> : null}
              <label className="btn btn-ghost btn-sm">
                {copy.uploadCover}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) uploadImage(file, (src) => setEditingDossier((prev) => ({ ...prev, coverSrc: src })))
                    event.target.value = ''
                  }}
                />
              </label>
              {editingDossier.id ? (
                <>
                  <label className="btn btn-ghost btn-sm">
                    {editingDossier.hasPdf ? copy.replacePdf : copy.uploadPdf}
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
                  <UploadBar progress={progress} label={fill(copy.progress, { n: progress })} />
                  {editingDossier.hasPdf ? (
                    <a className="btn btn-ghost btn-sm" href={`/api/admin/sponsorship/dossiers/${editingDossier.id}/pdf`} target="_blank" rel="noreferrer">
                      {copy.preview}
                    </a>
                  ) : null}
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => openShare(editingDossier.id)}>
                    {copy.share}
                  </button>
                </>
              ) : null}
              <div className="adm-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? copy.saving : copy.save}
                </button>
                {editingDossier.id ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={async () => {
                      if (!window.confirm(copy.confirmDelete)) return
                      await adminApi.deleteSponsorshipDossier(editingDossier.id)
                      setDossiers((list) => (list || []).filter((item) => item.id !== editingDossier.id))
                      setEditingDossier(null)
                    }}
                  >
                    {copy.delete}
                  </button>
                ) : null}
              </div>
              {editingDossier.versionHistory?.length ? (
                <div className="adm-muted">
                  {editingDossier.versionHistory.slice(0, 6).map((entry) => (
                    <p key={entry.version}>
                      v{entry.version} · {entry.originalName} · {Math.round((entry.bytes || 0) / 1024)} KB
                    </p>
                  ))}
                </div>
              ) : null}
            </form>
          ) : null}
        </div>
      ) : null}

      {tab === 'projects' && canManage ? (
        <div className="adm-split">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <h2>{copy.tabs.projects}</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditingProject(emptyProject())}>
                {copy.new}
              </button>
            </div>
            <ul className="adm-list">
              {(projects || []).map((item) => (
                <li key={item.id}>
                  <button type="button" className="adm-list-btn" onClick={() => setEditingProject({ ...item, objectives: (item.objectives || []).join('\n') })}>
                    <strong>{item.title}</strong>
                    <small>{item.published ? copy.fields.published : copy.statuses.draft}</small>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {editingProject ? (
            <form
              className="adm-panel"
              onSubmit={async (event) => {
                event.preventDefault()
                setBusy(true)
                try {
                  const body = {
                    ...editingProject,
                    slug: editingProject.slug || slugify(editingProject.title),
                    objectives: String(editingProject.objectives || '')
                      .split('\n')
                      .map((line) => line.trim())
                      .filter(Boolean),
                  }
                  const { item } = await adminApi.saveSponsorshipProject(body)
                  setProjects((list) => {
                    const rest = (list || []).filter((entry) => entry.id !== item.id)
                    return [item, ...rest]
                  })
                  setEditingProject({ ...item, objectives: (item.objectives || []).join('\n') })
                  flash(copy.saved)
                } catch (err) {
                  setError(err)
                } finally {
                  setBusy(false)
                }
              }}
            >
              <Field label={copy.fields.title}>
                <input
                  value={editingProject.title}
                  onChange={(event) =>
                    setEditingProject((prev) => ({
                      ...prev,
                      title: event.target.value,
                      slug: prev.id ? prev.slug : slugify(event.target.value),
                    }))
                  }
                  required
                />
              </Field>
              <Field label={copy.fields.slug}>
                <input value={editingProject.slug} onChange={(event) => setEditingProject((prev) => ({ ...prev, slug: slugify(event.target.value) }))} required />
              </Field>
              <Field label={copy.fields.description}>
                <textarea rows={4} value={editingProject.description || ''} onChange={(event) => setEditingProject((prev) => ({ ...prev, description: event.target.value }))} />
              </Field>
              <Field label={copy.fields.objectives}>
                <textarea rows={4} value={editingProject.objectives || ''} onChange={(event) => setEditingProject((prev) => ({ ...prev, objectives: event.target.value }))} />
              </Field>
              <div className="adm-grid-2">
                <Field label={copy.fields.edition}>
                  <input value={editingProject.edition || ''} onChange={(event) => setEditingProject((prev) => ({ ...prev, edition: event.target.value }))} />
                </Field>
                <Field label={copy.fields.year}>
                  <input value={editingProject.year || ''} onChange={(event) => setEditingProject((prev) => ({ ...prev, year: event.target.value }))} />
                </Field>
              </div>
              <div className="adm-grid-2">
                <Field label={copy.fields.dateLabel}>
                  <input value={editingProject.dateLabel || ''} onChange={(event) => setEditingProject((prev) => ({ ...prev, dateLabel: event.target.value }))} />
                </Field>
                <Field label={copy.fields.location}>
                  <input value={editingProject.location || ''} onChange={(event) => setEditingProject((prev) => ({ ...prev, location: event.target.value }))} />
                </Field>
              </div>
              <Field label={copy.fields.status}>
                <select value={editingProject.sponsorshipStatus} onChange={(event) => setEditingProject((prev) => ({ ...prev, sponsorshipStatus: event.target.value }))}>
                  {Object.entries(copy.projectStatuses).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={copy.fields.dossierSlug}>
                <input value={editingProject.dossierSlug || ''} onChange={(event) => setEditingProject((prev) => ({ ...prev, dossierSlug: slugify(event.target.value) }))} />
              </Field>
              <label className="adm-check">
                <input type="checkbox" checked={Boolean(editingProject.published)} onChange={(event) => setEditingProject((prev) => ({ ...prev, published: event.target.checked }))} />
                <span>{copy.fields.published}</span>
              </label>
              <label className="btn btn-ghost btn-sm">
                {copy.uploadCover}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) uploadImage(file, (src) => setEditingProject((prev) => ({ ...prev, coverSrc: src })))
                    event.target.value = ''
                  }}
                />
              </label>
              <div className="adm-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? copy.saving : copy.save}
                </button>
                {editingProject.id ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={async () => {
                      if (!window.confirm(copy.confirmDelete)) return
                      await adminApi.deleteSponsorshipProject(editingProject.id)
                      setProjects((list) => (list || []).filter((item) => item.id !== editingProject.id))
                      setEditingProject(null)
                    }}
                  >
                    {copy.delete}
                  </button>
                ) : null}
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {tab === 'partners' && canManage ? (
        <div className="adm-split">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <h2>{copy.tabs.partners}</h2>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditingPartner(emptyPartner())}>
                {copy.new}
              </button>
            </div>
            <ul className="adm-list">
              {(partners || []).map((item) => (
                <li key={item.id}>
                  <button type="button" className="adm-list-btn" onClick={() => setEditingPartner(item)}>
                    <strong>{item.name}</strong>
                    <small>{item.visible ? copy.fields.visible : '—'}</small>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {editingPartner ? (
            <form
              className="adm-panel"
              onSubmit={async (event) => {
                event.preventDefault()
                setBusy(true)
                try {
                  const { item } = await adminApi.saveSponsorshipPartner(editingPartner)
                  setPartners((list) => {
                    const rest = (list || []).filter((entry) => entry.id !== item.id)
                    return [item, ...rest]
                  })
                  setEditingPartner(item)
                  flash(copy.saved)
                } catch (err) {
                  setError(err)
                } finally {
                  setBusy(false)
                }
              }}
            >
              <Field label={copy.fields.name}>
                <input value={editingPartner.name} onChange={(event) => setEditingPartner((prev) => ({ ...prev, name: event.target.value }))} required />
              </Field>
              <Field label={copy.fields.type}>
                <select value={editingPartner.type} onChange={(event) => setEditingPartner((prev) => ({ ...prev, type: event.target.value }))}>
                  {Object.entries(copy.partnerTypes).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={copy.fields.website}>
                <input value={editingPartner.website || ''} onChange={(event) => setEditingPartner((prev) => ({ ...prev, website: event.target.value }))} />
              </Field>
              <Field label={copy.fields.history}>
                <textarea rows={3} value={editingPartner.history || ''} onChange={(event) => setEditingPartner((prev) => ({ ...prev, history: event.target.value }))} />
              </Field>
              <label className="adm-check">
                <input type="checkbox" checked={Boolean(editingPartner.visible)} onChange={(event) => setEditingPartner((prev) => ({ ...prev, visible: event.target.checked }))} />
                <span>{copy.fields.visible}</span>
              </label>
              <label className="btn btn-ghost btn-sm">
                {copy.uploadLogo}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) uploadImage(file, (src) => setEditingPartner((prev) => ({ ...prev, logoSrc: src })))
                    event.target.value = ''
                  }}
                />
              </label>
              <div className="adm-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? copy.saving : copy.save}
                </button>
                {editingPartner.id ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={async () => {
                      if (!window.confirm(copy.confirmDelete)) return
                      await adminApi.deleteSponsorshipPartner(editingPartner.id)
                      setPartners((list) => (list || []).filter((item) => item.id !== editingPartner.id))
                      setEditingPartner(null)
                    }}
                  >
                    {copy.delete}
                  </button>
                ) : null}
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {tab === 'requests' ? (
        <div className="adm-split">
          <div className="adm-panel">
            <div className="adm-panel-head">
              <h2>{copy.tabs.requests}</h2>
              <select value={requestFilter} onChange={(event) => setRequestFilter(event.target.value)}>
                <option value="">{copy.filterAll || 'All'}</option>
                {Object.entries(copy.requestStatuses).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <ul className="adm-list">
              {(requests?.items || []).map((item) => (
                <li key={item.id}>
                  <button type="button" className={`adm-list-btn${activeRequest?.id === item.id ? ' is-on' : ''}`} onClick={() => setActiveRequest(item)}>
                    <strong>{item.company}</strong>
                    <small>
                      {copy.requestStatuses[item.status]} · {item.contactName}
                    </small>
                  </button>
                </li>
              ))}
              {!requests?.items?.length ? <li className="adm-empty">{copy.empty}</li> : null}
            </ul>
          </div>
          {activeRequest ? (
            <form
              className="adm-panel"
              onSubmit={async (event) => {
                event.preventDefault()
                const form = new FormData(event.currentTarget)
                setBusy(true)
                try {
                  const { item } = await adminApi.saveSponsorshipRequest(activeRequest.id, {
                    status: form.get('status'),
                    assignee: form.get('assignee'),
                    followUpAt: form.get('followUpAt') || null,
                    note: form.get('note') || undefined,
                  })
                  setActiveRequest(item)
                  setRequests((data) => ({
                    ...data,
                    items: (data?.items || []).map((entry) => (entry.id === item.id ? item : entry)),
                    newCount: (data?.items || []).map((entry) => (entry.id === item.id ? item : entry)).filter((entry) => entry.status === 'new').length,
                  }))
                  flash(copy.saved)
                  event.currentTarget.reset()
                } catch (err) {
                  setError(err)
                } finally {
                  setBusy(false)
                }
              }}
            >
              <p>
                <strong>{activeRequest.company}</strong>
                <br />
                {activeRequest.contactName} · <a href={`mailto:${activeRequest.email}`}>{activeRequest.email}</a>
                {activeRequest.phone ? ` · ${activeRequest.phone}` : ''}
              </p>
              <p className="adm-muted">{activeRequest.message}</p>
              <Field label={copy.fields.status}>
                <select name="status" defaultValue={activeRequest.status}>
                  {Object.entries(copy.requestStatuses).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={copy.fields.assignee}>
                <input name="assignee" defaultValue={activeRequest.assignee || ''} />
              </Field>
              <Field label={copy.fields.followUpAt}>
                <input name="followUpAt" type="date" defaultValue={activeRequest.followUpAt ? String(activeRequest.followUpAt).slice(0, 10) : ''} />
              </Field>
              <Field label={copy.fields.note}>
                <textarea name="note" rows={3} />
              </Field>
              {activeRequest.notes?.length ? (
                <ul className="adm-muted">
                  {activeRequest.notes.map((note) => (
                    <li key={note.id}>
                      {note.author}: {note.text}
                    </li>
                  ))}
                </ul>
              ) : null}
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? copy.saving : copy.save}
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      {tab === 'analytics' && canManage ? (
        <div className="adm-panel">
          <h2>{copy.tabs.analytics}</h2>
          <p className="adm-muted">{copy.analytics.note}</p>
          {!analytics ? (
            <LoadingState rows={3} />
          ) : (
            <>
              <ul className="adm-stat-row">
                <li>
                  <strong>{analytics.byType?.view || 0}</strong>
                  <span>{copy.analytics.views}</span>
                </li>
                <li>
                  <strong>{analytics.byType?.download_click || 0}</strong>
                  <span>{copy.analytics.downloadClicks}</span>
                </li>
                <li>
                  <strong>{analytics.byType?.download || 0}</strong>
                  <span>{copy.analytics.downloads}</span>
                </li>
                <li>
                  <strong>{analytics.byType?.request || 0}</strong>
                  <span>{copy.analytics.requests}</span>
                </li>
              </ul>
              <ul className="adm-list">
                {(analytics.dossiers || []).map((item) => (
                  <li key={item.id}>
                    <div className="adm-list-btn">
                      <strong>{item.title}</strong>
                      <small>
                        {item.views} views · {item.downloadClicks} clicks · {item.downloads} downloads
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : null}

      {tab === 'settings' && canManage && settings ? (
        <form
          className="adm-panel"
          onSubmit={async (event) => {
            event.preventDefault()
            setBusy(true)
            try {
              const { settings: next } = await adminApi.saveSponsorshipSettings(settings)
              setSettings(next)
              flash(copy.saved)
            } catch (err) {
              setError(err)
            } finally {
              setBusy(false)
            }
          }}
        >
          <Field label={copy.fields.contactEmail}>
            <input type="email" value={settings.contactEmail || ''} onChange={(event) => setSettings((prev) => ({ ...prev, contactEmail: event.target.value }))} />
          </Field>
          <Field label={copy.fields.peopleSupported}>
            <input
              type="number"
              min="0"
              value={settings.peopleSupported ?? ''}
              onChange={(event) => setSettings((prev) => ({ ...prev, peopleSupported: event.target.value === '' ? null : Number(event.target.value) }))}
            />
          </Field>
          <label className="adm-check">
            <input type="checkbox" checked={Boolean(settings.showActiveMembers)} onChange={(event) => setSettings((prev) => ({ ...prev, showActiveMembers: event.target.checked }))} />
            <span>{copy.fields.showActiveMembers}</span>
          </label>
          <Field label={copy.fields.activeMembersOverride}>
            <input
              type="number"
              min="0"
              value={settings.activeMembersOverride ?? ''}
              onChange={(event) => setSettings((prev) => ({ ...prev, activeMembersOverride: event.target.value === '' ? null : Number(event.target.value) }))}
            />
          </Field>
          <Field label={copy.fields.heroImage}>
            <input value={settings.heroImage || ''} onChange={(event) => setSettings((prev) => ({ ...prev, heroImage: event.target.value }))} />
          </Field>
          <label className="adm-check">
            <input type="checkbox" checked={settings.pageEnabled !== false} onChange={(event) => setSettings((prev) => ({ ...prev, pageEnabled: event.target.checked }))} />
            <span>{copy.fields.pageEnabled}</span>
          </label>
          <Field label={copy.featured}>
            <select value={settings.featuredDossier || ''} onChange={(event) => setSettings((prev) => ({ ...prev, featuredDossier: event.target.value || null }))}>
              <option value="">—</option>
              {(dossiers || []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </Field>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? copy.saving : copy.save}
          </button>
        </form>
      ) : null}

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
