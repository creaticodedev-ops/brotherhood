import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18nProvider'
import { LangSwitch, Logo } from '../landing/ui'
import { adminApi } from './api'
import { ApplicationDrawer } from './ApplicationDrawer'
import { Applications } from './Applications'
import { AuditDesk } from './AuditDesk'
import { CaisseDesk } from './CaisseDesk'
import { CommandHome } from './CommandHome'
import { MissionsDesk } from './MissionsDesk'
import { TeamDesk } from './TeamDesk'
import { formatCount } from './format'
import { ContentDesk } from './ContentDesk'
import { EventDesk } from './EventDesk'
import { ApplicationsIcon, BellIcon, CalendarIcon, CloseIcon, ContentIcon, EventIcon, ExternalIcon, JournalIcon, LogoutIcon, MenuIcon, MerchIcon, MissionIcon, OverviewIcon, SettingsIcon, SponsorshipIcon, TeamIcon, WalletIcon } from './icons'
import { MerchDesk } from './MerchDesk'
import { SponsorshipDesk } from './SponsorshipDesk'
import { NotificationPanel, Toasts } from './NotificationCenter'
import { useOpsCopy } from './opsCopy'
import { ErrorState, LoadingState } from './parts'
import { RegistrationDesk } from './RegistrationDesk'
import { Settings } from './Settings'
import { useAdminText } from './strings'
import { useAdminStream } from './useAdminStream'
import { useNotifications } from './useNotifications'

const ID = /^[a-f0-9]{24}$/i
const REFRESH_BATCH_MS = 150

const VIEW_PATHS = {
  overview: '/admin',
  applications: '/admin/applications',
  missions: '/admin/missions',
  caisse: '/admin/caisse',
  team: '/admin/team',
  audit: '/admin/audit',
  content: '/admin/content',
  sponsorship: '/admin/sponsorship',
  merch: '/admin/merch',
  registration: '/admin/registration',
  events: '/admin/events',
  settings: '/admin/settings',
}

const readRoute = () => {
  const { pathname, search } = window.location
  const id = new URLSearchParams(search).get('open')
  const view = Object.keys(VIEW_PATHS).find((key) => key !== 'overview' && new RegExp(`^${VIEW_PATHS[key]}/?$`).test(pathname)) || 'overview'
  return { view, id: id && ID.test(id) ? id : null }
}

const pathFor = ({ view, id }) => `${VIEW_PATHS[view] || VIEW_PATHS.overview}${id ? `?open=${id}` : ''}`

const useStats = (version, days) => {
  const [state, setState] = useState({ data: null, error: null })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    adminApi
      .stats(controller.signal, days)
      .then((data) => setState({ data, error: null }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState((prev) => ({ ...prev, error }))
      })
    return () => controller.abort()
  }, [version, attempt, days])
  return { ...state, retry: useCallback(() => setAttempt((n) => n + 1), []) }
}

const AccessDenied = ({ onHome }) => {
  const a = useAdminText()
  return (
    <section className="adm-view adm-denied" role="alert">
      <p className="kicker">{a('access.kicker')}</p>
      <h1 className="adm-title">{a('access.title')}</h1>
      <p className="adm-lead">{a('access.body')}</p>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onHome}>
        {a('access.home')}
      </button>
    </section>
  )
}

export const Dashboard = ({ onLogout }) => {
  const a = useAdminText()
  const ops = useOpsCopy()
  const { locale } = useI18n()
  const [route, setRoute] = useState(readRoute)
  const [days, setDays] = useState(30)
  const [version, setVersion] = useState(0)
  const [fresh, setFresh] = useState(() => new Set())
  const [toasts, setToasts] = useState([])
  const [panelOpen, setPanelOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [actor, setActor] = useState(null)
  const center = useNotifications()
  const stats = useStats(version, days)
  const { add: addNotification, sync: syncNotifications, reload: reloadNotifications, setRead, unread } = center

  const navigate = useCallback((next, replace = false) => {
    const path = pathFor(next)
    if (path !== `${window.location.pathname}${window.location.search}`) window.history[replace ? 'replaceState' : 'pushState'](null, '', path)
    setRoute(next)
    setMenuOpen(false)
  }, [])

  const [actorError, setActorError] = useState(null)
  const [actorAttempt, setActorAttempt] = useState(0)
  useEffect(() => {
    adminApi
      .session()
      .then((data) => {
        setActor(data)
        setActorError(null)
      })
      .catch(setActorError)
  }, [actorAttempt])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route.view])

  useEffect(() => {
    const current = readRoute()
    if (pathFor(current) !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, '', pathFor(current))
    const onPop = () => setRoute(readRoute())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    const title = a('meta.title')
    document.title = unread ? `(${unread > 99 ? '99+' : unread}) ${title}` : title
  }, [a, unread, locale])

  useEffect(() => {
    if (!menuOpen) return undefined
    const onKey = (event) => event.key === 'Escape' && setMenuOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const refreshTimer = useRef(0)
  const refresh = useCallback(() => {
    clearTimeout(refreshTimer.current)
    refreshTimer.current = setTimeout(() => setVersion((n) => n + 1), REFRESH_BATCH_MS)
  }, [])

  useEffect(() => () => clearTimeout(refreshTimer.current), [])

  const live = useAdminStream((type, data) => {
    if (type === 'registration') {
      addNotification(data.notification)
      setToasts((list) => [{ id: data.notification.id, notification: data.notification }, ...list.filter((item) => item.id !== data.notification.id)])
      setFresh((set) => new Set(set).add(data.application.id))
      refresh()
    } else if (type === 'partnership' || type === 'merch_order') {
      addNotification(data.notification)
      setToasts((list) => [{ id: data.notification.id, notification: data.notification }, ...list.filter((item) => item.id !== data.notification.id)])
      refresh()
    } else if (type === 'application') {
      refresh()
    } else if (type === 'notifications') {
      syncNotifications(data)
    } else if (type === 'resync') {
      refresh()
      reloadNotifications()
    }
  })

  const goTo = useCallback((view, intent) => navigate({ view, intent: intent ? { ...intent, key: Date.now() } : null }), [navigate])

  const openApplication = useCallback(
    (id) => {
      setPanelOpen(false)
      navigate({ view: route.view, id })
    },
    [navigate, route.view],
  )

  const openNotification = useCallback(
    (item) => {
      setPanelOpen(false)
      if (item?.kind === 'partnership') {
        navigate({ view: 'sponsorship', intent: { requestId: item.partnershipRequest, tab: 'requests', key: Date.now() } })
        return
      }
      if (item?.kind === 'merch_order') {
        navigate({ view: 'merch', intent: { orderId: item.merchOrder, tab: 'orders', key: Date.now() } })
        return
      }
      if (item?.registration) navigate({ view: route.view === 'sponsorship' || route.view === 'merch' ? 'applications' : route.view, id: item.registration })
    },
    [navigate, route.view],
  )

  const dismissToast = useCallback((id) => setToasts((list) => list.filter((item) => item.id !== id)), [])

  const openToast = useCallback(
    (toast) => {
      dismissToast(toast.id)
      if (!toast.notification.read) setRead(toast.notification.id, true)
      openNotification(toast.notification)
    },
    [setRead, dismissToast, openNotification],
  )

  const pendingCount = (stats.data?.statuses?.pending?.count || 0) + (stats.data?.statuses?.new?.count || 0)
  const permit = (permission) => Boolean(actor?.permissions?.includes('*') || actor?.permissions?.includes(permission))
  const superAdmin = actor?.superAdmin === true
  const show = {
    overview: true,
    applications: permit('recruitment.review') || permit('recruitment.decide'),
    missions: Boolean(actor),
    caisse: permit('finance.record') || permit('finance.approve'),
    team: superAdmin,
    audit: permit('audit.read'),
    content: permit('content.manage'),
    sponsorship: permit('sponsorship.manage'),
    merch:
      permit('merch.products') ||
      permit('merch.collections') ||
      permit('merch.orders') ||
      permit('merch.inventory') ||
      permit('merch.finance') ||
      permit('merch.settings') ||
      permit('merch.analytics'),
    settings: superAdmin,
    registration: permit('registration.manage'),
    events: permit('events.manage') || permit('events.operate'),
    notifications:
      permit('recruitment.review') ||
      permit('recruitment.decide') ||
      permit('members.read') ||
      permit('sponsorship.manage') ||
      permit('merch.orders') ||
      permit('merch.products') ||
      permit('merch.analytics'),
  }

  const navLink = (view, Icon, extra = null) => (
    <a
      href={pathFor({ view })}
      className="adm-nav-link"
      aria-current={route.view === view ? 'page' : undefined}
      onClick={(event) => {
        event.preventDefault()
        navigate({ view })
      }}
    >
      <Icon />
      <span>{a(`nav.${view}`)}</span>
      {extra}
    </a>
  )

  return (
    <div className={`adm${menuOpen ? ' is-menu' : ''}`}>
      <aside className="adm-side" id="adm-side" aria-label={a('nav.primary')}>
        <div className="adm-side-top">
          <a
            href="/admin"
            className="adm-side-logo"
            onClick={(event) => {
              event.preventDefault()
              navigate({ view: 'overview' })
            }}
          >
            <Logo eager />
          </a>
          <button type="button" className="adm-icon-btn adm-side-close" onClick={() => setMenuOpen(false)} aria-label={a('nav.close')}>
            <CloseIcon />
          </button>
        </div>
        <p className="adm-side-label">{a('brand')}</p>

        <nav className="adm-nav">
          {navLink('overview', OverviewIcon)}
          {show.applications ? navLink('applications', ApplicationsIcon, pendingCount ? <span className="adm-count">{formatCount(pendingCount, locale)}</span> : null) : null}
          {show.missions ? navLink('missions', MissionIcon) : null}
          {show.caisse ? navLink('caisse', WalletIcon) : null}
          {show.notifications ? (
            <button
              type="button"
              className="adm-nav-link"
              onClick={() => {
                setMenuOpen(false)
                setPanelOpen(true)
              }}
            >
              <BellIcon />
              <span>{a('nav.notifications')}</span>
              {unread ? <span className="adm-count is-alert">{formatCount(unread, locale)}</span> : null}
            </button>
          ) : null}
          {show.content || show.sponsorship || show.merch || show.registration || show.events ? <p className="adm-nav-group">{a('nav.groupSite')}</p> : null}
          {show.content ? navLink('content', ContentIcon) : null}
          {show.sponsorship ? navLink('sponsorship', SponsorshipIcon) : null}
          {show.merch ? navLink('merch', MerchIcon) : null}
          {show.registration ? navLink('registration', CalendarIcon) : null}
          {show.events ? navLink('events', EventIcon) : null}
          {show.team || show.audit || show.settings ? <p className="adm-nav-group">{a('nav.groupAdmin')}</p> : null}
          {show.team ? navLink('team', TeamIcon) : null}
          {show.audit ? navLink('audit', JournalIcon) : null}
          {show.settings ? navLink('settings', SettingsIcon) : null}
        </nav>

        <div className="adm-side-foot">
          {actor ? (
            <p className="adm-side-account">
              <span className="adm-side-avatar" aria-hidden="true">
                {(actor.name || '·').trim().slice(0, 1).toUpperCase()}
              </span>
              <span>
                <strong dir="auto">{actor.name}</strong>
                <small>{a(`team.roles.${actor.superAdmin ? 'superadmin' : actor.role}`)}</small>
              </span>
            </p>
          ) : null}
          <div className="adm-side-lang">
            <span>{a('nav.language')}</span>
            <LangSwitch />
          </div>
          <a className="adm-nav-link is-quiet" href="/" target="_blank" rel="noopener noreferrer">
            <ExternalIcon />
            <span>{a('nav.site')}</span>
          </a>
          <button type="button" className="adm-nav-link is-quiet" onClick={onLogout}>
            <LogoutIcon />
            <span>{a('nav.logout')}</span>
          </button>
        </div>
      </aside>
      <div className="adm-side-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />

      <div className="adm-main">
        <header className="adm-top">
          <button
            type="button"
            className="adm-icon-btn adm-burger"
            onClick={() => setMenuOpen(true)}
            aria-label={a('nav.open')}
            aria-expanded={menuOpen}
            aria-controls="adm-side"
          >
            <MenuIcon />
          </button>
          <a
            href="/admin"
            className="adm-top-logo"
            onClick={(event) => {
              event.preventDefault()
              navigate({ view: 'overview' })
            }}
          >
            <Logo />
          </a>
          <p className="adm-crumb">
            <span>{a('brand')}</span>
            <span aria-hidden="true">/</span>
            <strong>{a(`nav.${route.view}`)}</strong>
          </p>
          <p className={`adm-live${live ? ' is-on' : ''}`} role="status">
            <i aria-hidden="true" />
            <span>{a(live ? 'live.on' : 'live.off')}</span>
          </p>
          {show.notifications ? (
            <button
              type="button"
              className={`adm-icon-btn adm-bell${unread ? ' has-unread' : ''}`}
              onClick={() => setPanelOpen(true)}
              aria-label={a('notifications.bell', { n: unread })}
              aria-haspopup="dialog"
              aria-expanded={panelOpen}
            >
              <BellIcon />
              {unread ? (
                <span className="adm-badge" key={unread}>
                  {unread > 99 ? '99+' : unread}
                </span>
              ) : null}
            </button>
          ) : null}
        </header>

        <main className="adm-content" id="main">
          {!actor ? (
            actorError ? <ErrorState error={actorError} onRetry={() => setActorAttempt((n) => n + 1)} /> : <LoadingState label={ops.common.loading} rows={4} />
          ) : route.view !== 'overview' && !show[route.view] ? (
            <AccessDenied onHome={() => navigate({ view: 'overview' })} />
          ) : route.view === 'settings' ? (
            <Settings />
          ) : route.view === 'registration' ? (
            <RegistrationDesk />
          ) : route.view === 'events' ? (
            <EventDesk actor={actor} canManage={permit('events.manage')} />
          ) : route.view === 'content' ? (
            <ContentDesk key={route.intent?.key} intent={route.intent} />
          ) : route.view === 'sponsorship' ? (
            <SponsorshipDesk key={route.intent?.key} intent={route.intent} canManage={permit('sponsorship.manage')} />
          ) : route.view === 'merch' ? (
            <MerchDesk key={route.intent?.key} intent={route.intent} can={permit} />
          ) : route.view === 'applications' ? (
            <Applications
              version={version}
              fresh={fresh}
              onOpen={openApplication}
              onChanged={refresh}
              canDelete={permit('recruitment.delete')}
              canSaveWhatsAppLink={permit('recruitment.decide') || permit('registration.manage')}
            />
          ) : route.view === 'missions' ? (
            <MissionsDesk key={route.intent?.key} intent={route.intent} canManage={permit('missions.manage')} canFinance={show.caisse} onNavigate={goTo} />
          ) : route.view === 'caisse' ? (
            <CaisseDesk key={route.intent?.key} intent={route.intent} />
          ) : route.view === 'team' ? (
            <TeamDesk />
          ) : route.view === 'audit' ? (
            <AuditDesk />
          ) : (
            <CommandHome
              actor={actor}
              permit={permit}
              show={show}
              stats={stats.data}
              error={stats.error}
              onRetry={stats.retry}
              days={days}
              onDays={setDays}
              version={version}
              onOpen={openApplication}
              onNavigate={goTo}
            />
          )}
        </main>
      </div>

      {route.id ? <ApplicationDrawer id={route.id} version={version} onClose={() => navigate({ view: route.view })} onChanged={refresh} /> : null}

      {show.notifications ? (
        <NotificationPanel open={panelOpen} center={center} onClose={() => setPanelOpen(false)} onOpenApplication={openApplication} onOpenNotification={openNotification} />
      ) : null}
      <Toasts toasts={toasts} onOpen={openToast} onDismiss={dismissToast} />
    </div>
  )
}
