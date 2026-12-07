import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { requestPersistentStorage } from './db'
import { LockScreen } from './components/LockScreen'
import { Panel } from './components/Panel'
import { useRoute, useSetting, useTheme, type Route } from './lib/hooks'
import { DEFAULT_LOCK, type LockConfig } from './lib/lock'
import { CalendarPage } from './pages/Calendar'
import { HubPage } from './pages/Hub'
import { IdeasPage } from './pages/Ideas'
import { PrayerPage } from './pages/Prayer'
import { SettingsPage } from './pages/Settings'
import { TasksPage } from './pages/Tasks'

const TITLES: Record<Exclude<Route, 'home'>, string> = {
  tasks: 'Tasks',
  calendar: 'Calendar',
  ideas: 'Ideas',
  prayer: 'Prayer times',
  settings: 'Settings',
}

export default function App() {
  const [theme, setTheme, palette, setPalette] = useTheme()
  const { loc, go, close } = useRoute()
  const [lock, , lockLoaded] = useSetting<LockConfig>('lock', DEFAULT_LOCK)
  const [locked, setLocked] = useState(true)
  const hiddenAt = useRef<number | null>(null)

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
    case 'prayer':
      section = <PrayerPage go={go} />
      break
    case 'settings':
      section = <SettingsPage theme={theme} setTheme={setTheme} palette={palette} setPalette={setPalette} />
      break
  }

  return (
    <>
      <div inert={loc.route !== "home"}>
        <HubPage go={go} lockEnabled={lock.enabled} onLock={lockNow} />
      </div>
      {loc.route !== 'home' && (
        <Panel title={TITLES[loc.route]} onClose={close}>
          {section}
        </Panel>
      )}
    </>
  )
}
