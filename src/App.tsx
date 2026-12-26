import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { requestPersistentStorage } from './db'
import { ErrorBoundary, SectionCrashed } from './components/ErrorBoundary'
import { LockScreen } from './components/LockScreen'
import { Panel } from './components/Panel'
import { Toaster } from './components/Toast'
import { Skeleton, instantScrollWhenReduced, usePresence } from './components/ui'
import { WhatsNew } from './features/help/WhatsNew'
import { closeSheet, openSheet } from './features/hub/sheetStore'
import { lockVault } from './features/life/vault'
import { useShortcuts } from './features/hub/useShortcuts'
import { useTimeOfDayTheme } from './features/hub/useTimeOfDay'
import { useSectionState } from './features/profile/hooks'
import { SectionOff } from './features/profile/SectionOff'
import type { PageProps } from './features/types'
import { t } from './i18n'
import { AI_CONFIGURED } from './lib/ai'
import { useRoute, useSetting, useTheme, type Route, type RouteState } from './lib/hooks'
import { DEFAULT_LOCK, type LockConfig } from './lib/lock'
import { HubPage } from './pages/Hub'
// Ideas stays in the first download: the hub's own note box and its square use it already.
import { IdeasPage } from './pages/Ideas'
import { settingsPageFor } from './pages/settingsPages'
import { SECTION_BY_ROUTE } from './sections'

// Scrolls from code jump instead of gliding for people who asked for less motion.
instantScrollWhenReduced()

/** When a lazy part last made the page reload, so it never reloads in a loop. */
const RELOADED_KEY = 'hub-chunk-reload'

/**
 * Loads a part of Hub that isn't in the first download. If its file can't be fetched while
 * online, Hub was most likely updated and the old file is gone: reload once into the new
 * version. A failed load can be tried again (the section's "Try again"), because React
 * would otherwise remember the failure until the next reload.
 */
function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  const make = () =>
    lazy(() =>
      load().then(
        (component) => ({ default: component }),
        (e: unknown) => {
          // Not at once: React retries straight away, and has to find this failed load (not a
          // new one) to reach "Try again". Swapping it now made it load over and over.
          setTimeout(() => {
            Lazy = make()
          }, 1000)
          const last = Number(sessionStorage.getItem(RELOADED_KEY) ?? 0)
          if (navigator.onLine && Date.now() - last > 10_000) {
            sessionStorage.setItem(RELOADED_KEY, String(Date.now()))
            location.reload()
            return new Promise<never>(() => {})
          }
          throw e
        },
      ),
    )
  let Lazy = make()
  return function LazyPart(props: P) {
    return <Lazy {...props} />
  }
}

// Every section but the hub loads the first time it's opened. The service worker keeps
// all of them, so they open offline too (vite.config.ts, workbox globPatterns).
const TasksPage = lazyPart<Partial<PageProps>>(() => import('./pages/Tasks').then((m) => m.TasksPage))
const CalendarPage = lazyPart(() => import('./pages/Calendar').then((m) => m.CalendarPage))
const MailPage = lazyPart(() => import('./pages/Mail').then((m) => m.MailPage))
const FaithPage = lazyPart(() => import('./pages/Faith').then((m) => m.FaithPage))
const SchoolPage = lazyPart(() => import('./pages/School').then((m) => m.SchoolPage))
const HealthPage = lazyPart(() => import('./pages/Health').then((m) => m.HealthPage))
const MoneyPage = lazyPart(() => import('./pages/Money').then((m) => m.MoneyPage))
const LifePage = lazyPart(() => import('./pages/Life').then((m) => m.LifePage))
const SettingsPage = lazyPart(() => import('./pages/Settings').then((m) => m.SettingsPage))
// First-run setup, only ever needed once.
const OnboardingGate = lazyPart(() => import('./features/onboarding/OnboardingGate').then((m) => m.OnboardingGate))
// The hub's sheets (Ask Hub, plan my day…) and search are only opened after the hub is
// on screen, so they load just after it instead of holding it up.
const HubSheets = lazyPart(() => import('./features/hub/HubSheets').then((m) => m.HubSheets))
const SearchOverlay = lazyPart(() => import('./components/Search').then((m) => m.SearchOverlay))

/** What a section shows while its code loads (a moment, the first time only). */
function SectionLoading() {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4" role="status" aria-label={t('Loading')}>
      <Skeleton className="h-9 w-2/3 rounded-lg" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="card flex flex-col gap-3 p-4">
          <Skeleton className="w-1/3" />
          <Skeleton className="w-full" />
          <Skeleton className="w-5/6" />
        </div>
      ))}
    </div>
  )
}

export default function App() {
  const [theme, setTheme, palette, setPalette] = useTheme()
  useTimeOfDayTheme(palette)
  const { loc, go, close } = useRoute()
  const [lock, , lockLoaded] = useSetting<LockConfig>('lock', DEFAULT_LOCK)
  const [locked, setLocked] = useState(true)
  const hiddenAt = useRef<number | null>(null)
  const [searching, setSearching] = useState(false)
  const { enabled, loaded: sectionsLoaded } = useSectionState()
  const unlocked = lockLoaded && !(lock.enabled && locked)

  // Keyboard: ⌘K search and commands, n/e/…, g then a letter (see features/hub/shortcuts.ts).
  const goKey = useCallback((r: Route) => (r === 'home' ? close() : go(r)), [go, close])
  useShortcuts({ enabled: unlocked, searching, setSearching, go: goKey })

  // Home Screen shortcuts (long-press the app icon): #/?ask=1 opens Ask Hub, #/tasks?new=1 a
  // new task. Once unlocked; the address is tidied so Back and reloads don't open it again.
  const askParam = loc.route === 'home' && loc.params.get('ask') === '1'
  const newTaskParam = loc.route === 'tasks' && loc.params.get('new') === '1'
  useEffect(() => {
    if (!unlocked) return
    if (askParam) {
      if (AI_CONFIGURED) openSheet({ kind: 'ask' })
      close()
    } else if (newTaskParam) {
      openSheet({ kind: 'new-task' })
      go('tasks')
    }
  }, [unlocked, askParam, newTaskParam, go, close])

  useEffect(() => {
    void requestPersistentStorage()
  }, [])

  // Unlock straight away when no lock is set up.
  useEffect(() => {
    if (lockLoaded && !lock.enabled) setLocked(false)
  }, [lockLoaded, lock.enabled])

  // Lock again after the app has been in the background for a while.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now()
      } else if (hiddenAt.current !== null && lock.enabled) {
        if (Date.now() - hiddenAt.current >= lock.autoLockMinutes * 60_000) {
          closeSheet()
          lockVault()
          setLocked(true)
        }
        hiddenAt.current = null
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [lock.enabled, lock.autoLockMinutes])

  // Locking Hub locks the vault too, so getting past the app lock never finds it open.
  const lockNow = useCallback(() => {
    closeSheet()
    lockVault()
    setLocked(true)
  }, [])

  // The section stays on screen for a moment after closing so it can animate away.
  const open = loc.route !== 'home'
  const { mounted, closing } = usePresence(open, 190)
  const [shownLoc, setShownLoc] = useState<RouteState>(loc)
  if (open && shownLoc !== loc) setShownLoc(loc)

  if (!lockLoaded) return null
  if (lock.enabled && locked) return <LockScreen config={lock} onUnlock={() => setLocked(false)} />

  const sectionLoc = open ? loc : shownLoc
  let section: ReactNode = null
  switch (sectionLoc.route) {
    case 'tasks':
      section = <TasksPage params={sectionLoc.params} />
      break
    case 'calendar':
      section = <CalendarPage key={sectionLoc.params.get('d') ?? ''} initialDay={sectionLoc.params.get('d')} />
      break
    case 'ideas':
      section = <IdeasPage />
      break
    case 'mail':
      section = <MailPage go={go} params={sectionLoc.params} />
      break
    case 'prayer':
      section = <FaithPage go={go} params={sectionLoc.params} />
      break
    case 'school':
      section = <SchoolPage go={go} params={sectionLoc.params} />
      break
    case 'health':
      section = <HealthPage go={go} params={sectionLoc.params} />
      break
    case 'money':
      section = <MoneyPage go={go} params={sectionLoc.params} />
      break
    case 'life':
      section = <LifePage go={go} params={sectionLoc.params} />
      break
    case 'settings':
      section = <SettingsPage theme={theme} setTheme={setTheme} palette={palette} setPalette={setPalette} go={go} params={sectionLoc.params} />
      break
  }
  // Faith and School can be turned off (Settings → What's in Hub): an old link or a
  // notification lands on a note that says so, with a way to turn it back on. Nothing
  // shows until the profile has loaded, so neither flashes up first.
  const off = sectionLoc.route === 'prayer' || sectionLoc.route === 'school' ? sectionLoc.route : null
  if (off && !enabled.has(off)) section = sectionsLoaded ? <SectionOff route={off} go={go} /> : null

  // A page inside Settings (Notifications…) titles the panel and gets "‹ Settings" back to the list.
  const settingsPage = sectionLoc.route === 'settings' ? settingsPageFor(sectionLoc.params) : null
  const title = settingsPage ? t(settingsPage.title) : sectionLoc.route === 'home' ? '' : t(SECTION_BY_ROUTE[sectionLoc.route].title)
  const tab = settingsPage ? settingsPage.id : (sectionLoc.params.get('tab') ?? '')

  return (
    <>
      {/* The panel makes the hub inert while it's open (useModal in components/ui.tsx). */}
      <div>
        <HubPage go={go} lockEnabled={lock.enabled} onLock={lockNow} onSearch={() => setSearching(true)} />
      </div>
      {mounted && sectionLoc.route !== 'home' && (
        <Panel title={title} onClose={close} closing={closing} back={settingsPage ? { label: t('Settings'), onClick: () => go('settings') } : undefined}>
          <ErrorBoundary key={`${sectionLoc.route}:${tab}`} fallback={(error, retry) => <SectionCrashed name={title} error={error} retry={retry} onClose={close} />}>
            <Suspense fallback={<SectionLoading />}>{section}</Suspense>
          </ErrorBoundary>
        </Panel>
      )}
      {/* Loaded just after the hub. If one can't load (offline before Hub was saved for
          offline use), only that part is missing; the hub keeps working. */}
      <ErrorBoundary fallback={() => null}>
        <Suspense fallback={null}>
          <HubSheets go={go} />
        </Suspense>
      </ErrorBoundary>
      <ErrorBoundary fallback={() => null}>
        <Suspense fallback={null}>
          <SearchOverlay open={searching} onClose={() => setSearching(false)} go={go} />
        </Suspense>
      </ErrorBoundary>
      <ErrorBoundary fallback={() => null}>
        <Suspense fallback={null}>
          <OnboardingGate theme={theme} setTheme={setTheme} palette={palette} setPalette={setPalette} />
        </Suspense>
      </ErrorBoundary>
      <WhatsNew />
      <Toaster />
    </>
  )
}
