import { CalendarDays, CloudOff, House, Lightbulb, ListChecks, Lock, Settings as Cog } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { requestPersistentStorage } from './db'
import { LockScreen } from './components/LockScreen'
import { cx } from './components/ui'
import { useOnline, useRoute, useSetting, useTheme, type Route } from './lib/hooks'
import { DEFAULT_LOCK, type LockConfig } from './lib/lock'
import { CalendarPage } from './pages/Calendar'
import { IdeasPage } from './pages/Ideas'
import { SettingsPage } from './pages/Settings'
import { TasksPage } from './pages/Tasks'
import { TodayPage } from './pages/Today'

const NAV: { route: Route; label: string; icon: typeof House }[] = [
  { route: 'today', label: 'Today', icon: House },
  { route: 'tasks', label: 'Tasks', icon: ListChecks },
  { route: 'calendar', label: 'Calendar', icon: CalendarDays },
  { route: 'ideas', label: 'Ideas', icon: Lightbulb },
  { route: 'settings', label: 'Settings', icon: Cog },
]

export default function App() {
  const [theme, setTheme] = useTheme()
  const [route, go] = useRoute()
  const online = useOnline()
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

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [route])

  if (!lockLoaded) return null
  if (lock.enabled && locked) return <LockScreen config={lock} onUnlock={() => setLocked(false)} />

  let page: ReactNode
  switch (route) {
    case 'today':
      page = <TodayPage go={go} />
      break
    case 'tasks':
      page = <TasksPage />
      break
    case 'calendar':
      page = <CalendarPage />
      break
    case 'ideas':
      page = <IdeasPage />
      break
    case 'settings':
      page = <SettingsPage theme={theme} setTheme={setTheme} />
      break
  }

  return (
    <div className="min-h-dvh md:flex">
      {/* Sidebar (laptop) */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-slate-200 bg-white/60 px-3 py-5 md:flex dark:border-slate-800 dark:bg-slate-950/40">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-8 w-8 rounded-lg" />
          <span className="text-lg font-bold tracking-tight">Hub</span>
        </div>
        <nav className="flex flex-col gap-0.5">
          {NAV.map(({ route: r, label, icon: Icon }) => (
            <a
              key={r}
              href={`#/${r}`}
              className={cx(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition',
                route === r
                  ? 'bg-teal-50 text-teal-800 dark:bg-teal-500/10 dark:text-teal-300'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/60',
              )}
            >
              <Icon size={18} />
              {label}
            </a>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-2 px-2 text-xs text-slate-400">
          {!online && <OfflineBadge />}
          {lock.enabled && (
            <button onClick={lockNow} className="flex items-center gap-2 py-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
              <Lock size={14} /> Lock now
            </button>
          )}
        </div>
      </aside>

      {/* Phone header */}
      <div className="pt-safe sticky top-0 z-30 bg-slate-50/85 backdrop-blur md:hidden dark:bg-[#0b1120]/85">
        <div className="flex h-11 items-center justify-between px-4">
          <span className="flex items-center gap-2 font-semibold">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-6 w-6 rounded-md" /> Hub
          </span>
          <div className="flex items-center gap-2">
            {!online && <OfflineBadge />}
            {lock.enabled && (
              <button onClick={lockNow} aria-label="Lock now" className="p-1.5 text-slate-500">
                <Lock size={17} />
              </button>
            )}
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-3 pb-28 md:px-8 md:pt-8 md:pb-12">{page}</main>

      {/* Tab bar (phone) */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/90 backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-950/90">
        <div className="grid grid-cols-5">
          {NAV.map(({ route: r, label, icon: Icon }) => (
            <a
              key={r}
              href={`#/${r}`}
              className={cx(
                'flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[10px] font-medium',
                route === r ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500 dark:text-slate-400',
              )}
            >
              <Icon size={22} strokeWidth={route === r ? 2.25 : 1.75} />
              {label}
            </a>
          ))}
        </div>
      </nav>
    </div>
  )
}

function OfflineBadge() {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300"
      title="You’re offline. Everything still works and is saved on this device."
    >
      <CloudOff size={12} /> Offline
    </span>
  )
}
