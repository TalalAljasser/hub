import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useState } from 'react'
import { db } from '../db'
import { PALETTES, readPalette, type PaletteId } from './palette'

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

export type Route = 'home' | 'tasks' | 'calendar' | 'mail' | 'ideas' | 'prayer' | 'school' | 'health' | 'money' | 'life' | 'settings'
const ROUTES: Route[] = ['home', 'tasks', 'calendar', 'mail', 'ideas', 'prayer', 'school', 'health', 'money', 'life', 'settings']

/** Opens a section, optionally with query params (e.g. go('school', { tab: 'exams' })). */
export type Go = (r: Route, params?: Record<string, string>) => void

export interface RouteState {
  route: Route
  params: URLSearchParams
}

function parse(hash: string): RouteState {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?')
  const route = ROUTES.includes(path as Route) ? (path as Route) : 'home'
  return { route, params: new URLSearchParams(query) }
}

function hashFor(r: Route, params?: Record<string, string>): string {
  const q = params && Object.keys(params).length ? `?${new URLSearchParams(params)}` : ''
  return `#/${r === 'home' ? '' : r}${q}`
}

/**
 * Hash routing for the hub. Sections open over the hub; `close` returns to it.
 * Opening a section from the hub adds a history entry (so Back closes it);
 * moving between sections replaces it, so Back always lands on the hub.
 */
export function useRoute(): { loc: RouteState; go: (r: Route, params?: Record<string, string>) => void; close: () => void } {
  const [loc, setLoc] = useState<RouteState>(() => parse(location.hash))
  useEffect(() => {
    const on = () => setLoc(parse(location.hash))
    window.addEventListener('hashchange', on)
    window.addEventListener('popstate', on)
    return () => {
      window.removeEventListener('hashchange', on)
      window.removeEventListener('popstate', on)
    }
  }, [])
  const go = useCallback((r: Route, params?: Record<string, string>) => {
    const hash = hashFor(r, params)
    const fromHub = parse(location.hash).route === 'home'
    if (r !== 'home' && fromHub) history.pushState({ fromHub: true }, '', hash)
    else history.replaceState(r === 'home' ? null : { fromHub: !!history.state?.fromHub }, '', hash)
    setLoc(parse(hash))
  }, [])
  const close = useCallback(() => {
    if (history.state?.fromHub) {
      history.back()
    } else {
      history.replaceState(null, '', hashFor('home'))
      setLoc(parse(''))
    }
  }, [])
  return { loc, go, close }
}

export type Theme = 'system' | 'light' | 'dark'

/** Applies light/dark and the colour palette, and matches the browser bar to the background. */
export function applyTheme(t: Theme, palette: PaletteId = readPalette()) {
  localStorage.setItem('hub-theme', t)
  localStorage.setItem('hub-palette', palette)
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.dataset.palette = palette
  const p = PALETTES.find((x) => x.id === palette) ?? PALETTES[0]
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', (dark ? p.dark : p.light)[0])
}

export function useTheme(): [Theme, (t: Theme) => void, PaletteId, (p: PaletteId) => void] {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('hub-theme') as Theme) || 'system')
  const [palette, setPalette] = useState<PaletteId>(readPalette)
  useEffect(() => {
    applyTheme(theme, palette)
    if (theme !== 'system') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => applyTheme('system', palette)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [theme, palette])
  return [theme, setTheme, palette, setPalette]
}
