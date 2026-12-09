import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { requestPersistentStorage } from './db'
import { ErrorBoundary, SectionCrashed } from './components/ErrorBoundary'
import { LockScreen } from './components/LockScreen'
import { Panel } from './components/Panel'
import { SearchOverlay } from './components/Search'
import { Toaster } from './components/Toast'
import { usePresence } from './components/ui'
import { HubSheets } from './features/hub/HubSheets'
import { closeSheet, openSheet } from './features/hub/sheetStore'
import { lockVault } from './features/life/vault'
import { useShortcuts } from './features/hub/useShortcuts'
import { useTimeOfDayTheme } from './features/hub/useTimeOfDay'
import { OnboardingGate } from './features/onboarding/OnboardingGate'
import { useSectionState } from './features/profile/hooks'
import { SectionOff } from './features/profile/SectionOff'
import { AI_CONFIGURED } from './lib/ai'
import { useRoute, useSetting, useTheme, type Route, type RouteState } from './lib/hooks'
import { DEFAULT_LOCK, type LockConfig } from './lib/lock'
import { CalendarPage } from './pages/Calendar'
import { HubPage } from './pages/Hub'
import { IdeasPage } from './pages/Ideas'
import { FaithPage } from './pages/Faith'
import { HealthPage } from './pages/Health'
import { LifePage } from './pages/Life'
import { MailPage } from './pages/Mail'
import { MoneyPage } from './pages/Money'
import { SchoolPage } from './pages/School'
import { SECTION_BY_ROUTE } from './sections'
import { SettingsPage } from './pages/Settings'
import { TasksPage } from './pages/Tasks'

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

  const title = sectionLoc.route === 'home' ? '' : SECTION_BY_ROUTE[sectionLoc.route].title

  return (
    <>
      <div inert={open}>
        <HubPage go={go} lockEnabled={lock.enabled} onLock={lockNow} onSearch={() => setSearching(true)} />
      </div>
      {mounted && sectionLoc.route !== 'home' && (
        <Panel title={title} onClose={close} closing={closing}>
          <ErrorBoundary
            key={`${sectionLoc.route}:${sectionLoc.params.get('tab') ?? ''}`}
            fallback={(error, retry) => <SectionCrashed name={title} error={error} retry={retry} onClose={close} />}
          >
            {section}
          </ErrorBoundary>
        </Panel>
      )}
      <HubSheets go={go} />
      <SearchOverlay open={searching} onClose={() => setSearching(false)} go={go} />
      <OnboardingGate theme={theme} setTheme={setTheme} palette={palette} setPalette={setPalette} />
      <Toaster />
    </>
  )
}
