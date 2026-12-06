import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useState } from 'react'
import { db } from '../db'

/**
 * A settings object stored on the device, merged over its defaults so new
 * fields get sensible values. Returns [value, update, loaded]; `update` merges
 * a patch into what's stored, so quick successive edits never undo each other.
 */
export function useSetting<T extends object>(key: string, fallback: T): [T, (patch: Partial<T>) => Promise<void>, boolean] {
  const row = useLiveQuery(() => db.kv.get(key).then((r) => r ?? null), [key])
  const update = useCallback(
    (patch: Partial<T>) =>
      db.transaction('rw', db.kv, async () => {
        const cur = (await db.kv.get(key))?.value as Partial<T> | undefined
        await db.kv.put({ key, value: { ...cur, ...patch } })
      }),
    [key],
  )
  const value = row ? ({ ...fallback, ...(row.value as Partial<T>) } as T) : fallback
  return [value, update, row !== undefined]
}

/** Current time, ticking every `ms` milliseconds. */
export function useNow(ms = 30_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms)
    const onVisible = () => document.visibilityState === 'visible' && setNow(new Date())
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [ms])
  return now
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])
  return online
}

export type Route = 'today' | 'tasks' | 'calendar' | 'ideas' | 'settings'
const ROUTES: Route[] = ['today', 'tasks', 'calendar', 'ideas', 'settings']

function readRoute(): Route {
  const r = location.hash.replace(/^#\/?/, '').split('?')[0] as Route
  return ROUTES.includes(r) ? r : 'today'
}

export function useRoute(): [Route, (r: Route) => void] {
  const [route, setRoute] = useState<Route>(readRoute)
  useEffect(() => {
    const onHash = () => setRoute(readRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const go = useCallback((r: Route) => {
    location.hash = `/${r}`
  }, [])
  return [route, go]
}

export type Theme = 'system' | 'light' | 'dark'

export function applyTheme(t: Theme) {
  localStorage.setItem('hub-theme', t)
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b1120' : '#f8fafc')
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('hub-theme') as Theme) || 'system')
  useEffect(() => {
    applyTheme(theme)
    if (theme !== 'system') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => applyTheme('system')
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [theme])
  return [theme, setTheme]
}
