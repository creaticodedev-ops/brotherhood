import { lazy, Suspense, useEffect, useState } from 'react'
import '../landing/landing.css'
import '../landing/hero.css'
import './site.css'
import { Home } from './Home'
import { EventPage } from './EventPage'
import { Recruit } from './Recruit'
import { About, Archive, Creative, NotFound, Privacy, SocialPage, StoryPage } from './Pages'
import { MEMBERSHIP_LAUNCH } from '../config/site'
import { Footer, Nav, useCopy } from './ui'
import '../styles/touch-forms.css'

const Join = lazy(() => import('./Join').then((module) => ({ default: module.Join })))
const Finalize = lazy(() => import('./Finalize').then((module) => ({ default: module.Finalize })))
const Sponsorship = lazy(() => import('./Sponsorship').then((module) => ({ default: module.Sponsorship })))
const Merchandising = lazy(() => import('./Merchandising').then((module) => ({ default: module.Merchandising })))

const OPEN_DURING_LAUNCH = new Set(['recruit', 'join', 'privacy', 'finalize', 'sponsorship', 'merchandising'])

const match = (pathname) => {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/') return { name: 'home', path }
  if (path === '/about') return { name: 'about', path }
  if (path === '/missions') return { name: 'missions', path }
  if (path === '/activities') return { name: 'activities', path }
  if (path === '/creative') return { name: 'creative', path }
  if (path === '/social') return { name: 'social', path }
  if (path === '/sponsorship') return { name: 'sponsorship', path }
  if (path === '/merchandising') return { name: 'merchandising', path }
  if (path === '/join') return { name: 'join', path }
  if (path === '/recruit') return { name: 'recruit', path }
  if (path === '/privacy') return { name: 'privacy', path }
  const legacyDossier = path.match(/^\/sponsorship\/dossiers\/([a-z0-9-]+)$/)
  if (legacyDossier) return { name: 'sponsorship', path: `/sponsorship/${legacyDossier[1]}`, slug: legacyDossier[1], redirect: `/sponsorship/${legacyDossier[1]}` }
  const dossier = path.match(/^\/sponsorship\/([a-z0-9-]+)$/)
  if (dossier) return { name: 'sponsorship', path, slug: dossier[1] }
  const merchProduct = path.match(/^\/merchandising\/([a-z0-9-]+)$/)
  if (merchProduct) return { name: 'merchandising', path, slug: merchProduct[1] }
  const finalize = path.match(/^\/finalize\/([A-Za-z0-9_-]{20,80})$/)
  if (finalize) return { name: 'finalize', path, token: finalize[1] }
  const event = path.match(/^\/events\/([a-z0-9-]+)$/)
  if (event) return { name: 'event', path, slug: event[1] }
  const mission = path.match(/^\/missions\/([a-z0-9-]+)$/)
  if (mission) return { name: 'story', path, slug: mission[1] }
  const activity = path.match(/^\/activities\/([a-z0-9-]+)$/)
  if (activity) return { name: 'story', path, slug: activity[1] }
  return { name: 'missing', path }
}

export const SiteApp = () => {
  const { pack } = useCopy()
  const [route, setRoute] = useState(() => match(window.location.pathname))

  useEffect(() => {
    const onPop = () => setRoute(match(window.location.pathname))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const launchGate = MEMBERSHIP_LAUNCH && !OPEN_DURING_LAUNCH.has(route.name)

  useEffect(() => {
    if (!launchGate) return
    window.history.replaceState(null, '', '/recruit')
    setRoute(match('/recruit'))
  }, [launchGate])

  useEffect(() => {
    if (!route.redirect) return
    window.history.replaceState(null, '', route.redirect)
    setRoute(match(route.redirect))
  }, [route.redirect])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route.path])

  let page = <NotFound />
  if (route.name === 'home') page = <Home />
  if (route.name === 'about') page = <About />
  if (route.name === 'missions') page = <Archive kind="mission" />
  if (route.name === 'activities') page = <Archive kind="activity" />
  if (route.name === 'story') page = <StoryPage key={route.slug} slug={route.slug} />
  if (route.name === 'event') page = <EventPage key={route.slug} slug={route.slug} />
  if (route.name === 'creative') page = <Creative />
  if (route.name === 'social') page = <SocialPage />
  if (route.name === 'sponsorship') {
    page = (
      <Suspense fallback={<div className="page-loading" role="status" aria-label={pack.a11y.loading} />}>
        <Sponsorship focusSlug={route.slug || null} />
      </Suspense>
    )
  }
  if (route.name === 'merchandising') {
    page = (
      <Suspense fallback={<div className="page-loading" role="status" aria-label={pack.a11y.loading} />}>
        <Merchandising slug={route.slug || null} />
      </Suspense>
    )
  }
  if (route.name === 'join') {
    page = (
      <Suspense fallback={<div className="page-loading" role="status" aria-label={pack.a11y.loading} />}>
        <Join />
      </Suspense>
    )
  }
  if (route.name === 'privacy') page = <Privacy />
  if (route.name === 'finalize') {
    return (
      <Suspense fallback={<div className="page-loading" role="status" aria-label={pack.a11y.loading} />}>
        <Finalize token={route.token} />
      </Suspense>
    )
  }
  if (route.name === 'recruit' || launchGate) {
    return (
      <div className="bh">
        <a className="skip-link" href="#main">
          {pack.a11y.skip}
        </a>
        <main id="main" tabIndex={-1}>
          <Recruit />
        </main>
        <Footer />
      </div>
    )
  }

  return (
    <div className="bh">
      <a className="skip-link" href="#main">
        {pack.a11y.skip}
      </a>
      <Nav path={route.path} />
      <main id="main" tabIndex={-1}>
        <div key={route.path} className="page-swap">
          {page}
        </div>
      </main>
      <Footer />
    </div>
  )
}

export default SiteApp
