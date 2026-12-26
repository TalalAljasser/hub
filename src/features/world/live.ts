import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../../i18n'
import { updatePref, usePref } from '../../lib/prefs'
import { fetchArrivals, fetchLineStatuses, type Arrival, type LineStatus } from './tfl'

/** A stop or station you follow. */
export interface SavedStop {
  id: string
  name: string
  letter?: string
  towards?: string
  modes: string[]
}

/** Your lines and stops; synced, so they're the same on your phone and laptop. */
export interface TransitPrefs {
  /** TfL line ids (e.g. 'victoria', 'elizabeth', 'liberty') and bus numbers ('25') */
  lines: string[]
  stops: SavedStop[]
}

export const DEFAULT_TRANSIT: TransitPrefs = { lines: [], stops: [] }

/** "Stop CA · towards Piccadilly Circus" */
export function stopDetail(stop: Pick<SavedStop, 'letter' | 'towards'>): string {
  return [stop.letter && t('Stop {letter}', { letter: stop.letter }), stop.towards && t('towards {place}', { place: stop.towards })].filter(Boolean).join(' · ')
}

export function useTransitPrefs() {
  return usePref<TransitPrefs>('transit', DEFAULT_TRANSIT)
}

/** Undo of a removal: puts only that stop back into what's saved now, so later changes stay. */
export async function restoreStop(stop: SavedStop, index: number): Promise<void> {
  await updatePref<TransitPrefs>('transit', (saved) => {
    const stops = saved?.stops ?? []
    if (stops.some((s) => s.id === stop.id)) return null
    return { stops: [...stops.slice(0, index), stop, ...stops.slice(index)] }
  })
}

/* ---------- Live data that refreshes itself ---------- */

const cache = new Map<string, { data: unknown; at: number }>()

export interface Live<T> {
  data: T | undefined
  /** When it was last fetched, ms (0 = never) */
  at: number
  error: string
  loading: boolean
  refresh: () => void
}

/**
 * Fetches `load` for `key` now and every `every` ms while Hub is on screen (and when it
 * comes back), keeping the last answer so it shows straight away next time. Null key = off.
 */
export function useLive<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>, every: number): Live<T> {
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const [nonce, setNonce] = useState(0)
  const [, setVersion] = useState(0)
  const loadRef = useRef(load)
  /** Set by the Refresh button: fetch now, however fresh the last answer is. */
  const forced = useRef(false)
  useEffect(() => {
    loadRef.current = load
  })

  useEffect(() => {
    if (!key) return
    const ctrl = new AbortController()
    let busy = false
    const run = async () => {
      if (busy || document.visibilityState !== 'visible') return
      busy = true
      try {
        const data = await loadRef.current(ctrl.signal)
        cache.set(key, { data, at: Date.now() })
        setErrors((e) => ({ ...e, [key]: '' }))
      } catch (e) {
        if (ctrl.signal.aborted) return
        setErrors((x) => ({ ...x, [key]: e instanceof Error ? e.message : t('Couldn’t load that.') }))
      } finally {
        busy = false
        if (!ctrl.signal.aborted) {
          setLoading(false)
          setVersion((v) => v + 1)
        }
      }
    }
    const due = () => Date.now() - (cache.get(key)?.at ?? 0) > every / 2
    if (forced.current || due()) void run()
    forced.current = false
    const timer = setInterval(() => void run(), every)
    const onVisible = () => document.visibilityState === 'visible' && due() && void run()
    const onOnline = () => void run()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      ctrl.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [key, every, nonce])

  const refresh = useCallback(() => {
    if (!key) return
    forced.current = true
    setLoading(true)
    setNonce((n) => n + 1)
  }, [key])

  const entry = key ? cache.get(key) : undefined
  return { data: entry?.data as T | undefined, at: entry?.at ?? 0, error: key ? (errors[key] ?? '') : '', loading, refresh }
}

/** Status of the lines you follow, every 2 minutes. */
export function useLineStatuses(ids: string[], on = true): Live<LineStatus[]> {
  const key = on && ids.length ? `lines:${ids.join(',')}` : null
  return useLive(key, (signal) => fetchLineStatuses(ids, signal), 120_000)
}

/** Live arrivals at a stop, every 30 seconds. */
export function useArrivals(stopId: string | undefined, on = true): Live<Arrival[]> {
  const key = on && stopId ? `arrivals:${stopId}` : null
  return useLive(key, (signal) => fetchArrivals(stopId!, signal), 30_000)
}
