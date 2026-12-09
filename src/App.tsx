import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { requestPersistentStorage } from './db'
import { ErrorBoundary, SectionCrashed } from './components/ErrorBoundary'
import { LockScreen } from './components/LockScreen'
import { Panel } from './components/Panel'
import { SearchOverlay } from './components/Search'
import { Toaster } from './components/Toast'
import { useRoute, useSetting, useTheme } from './lib/hooks'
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
  const { loc, go, close } = useRoute()
  const [lock, , lockLoaded] = useSetting<LockConfig>('lock', DEFAULT_LOCK)
  const [locked, setLocked] = useState(true)
  const hiddenAt = useRef<number | null>(null)
  const [searching, setSearching] = useState(false)

  // ⌘K / Ctrl+K: search everything.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearching((s) => !s)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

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
        if (Date.now() - hiddenAt.current >= lock.autoLockMinutes * 60_000) setLocked(true)
        hiddenAt.current = null
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [lock.enabled, lock.autoLockMinutes])

  const lockNow = useCallback(() => setLocked(true), [])

  if (!lockLoaded) return null
  if (lock.enabled && locked) return <LockScreen config={lock} onUnlock={() => setLocked(false)} />

  let section: ReactNode = null
  switch (loc.route) {
    case 'tasks':
      section = <TasksPage />
      break
    case 'calendar':
      section = <CalendarPage key={loc.params.get('d') ?? ''} initialDay={loc.params.get('d')} />
      break
    case 'ideas':
      section = <IdeasPage />
      break
    case 'mail':
      section = <MailPage go={go} params={loc.params} />
      break
    case 'prayer':
      section = <FaithPage go={go} params={loc.params} />
      break
    case 'school':
      section = <SchoolPage go={go} params={loc.params} />
      break
    case 'health':
      section = <HealthPage go={go} params={loc.params} />
      break
    case 'money':
      section = <MoneyPage go={go} params={loc.params} />
      break
    case 'life':
      section = <LifePage go={go} params={loc.params} />
      break
    case 'settings':
      section = <SettingsPage theme={theme} setTheme={setTheme} palette={palette} setPalette={setPalette} go={go} params={loc.params} />
      break
  }

  const title = loc.route === 'home' ? '' : SECTION_BY_ROUTE[loc.route].title

  return (
    <>
      <div inert={loc.route !== "home"}>
        <HubPage go={go} lockEnabled={lock.enabled} onLock={lockNow} onSearch={() => setSearching(true)} />
      </div>
      {loc.route !== 'home' && (
        <Panel title={title} onClose={close}>
          <ErrorBoundary
            key={`${loc.route}:${loc.params.get('tab') ?? ''}`}
            fallback={(error, retry) => <SectionCrashed name={title} error={error} retry={retry} onClose={close} />}
          >
            {section}
          </ErrorBoundary>
        </Panel>
      )}
      <SearchOverlay open={searching} onClose={() => setSearching(false)} go={go} />
      <Toaster />
    </>
  )
}
