import { useCallback, useEffect, useState } from 'react'
import { db } from '../db'
import { t } from '../i18n'
import { addToHistory, type WhoopDay } from '../features/health/coach'
import { serverErrorMessage } from '../features/profile/serverAccessLogic'
import { dayKeyOf } from './dates'
import { useSetting } from './hooks'
import { PUSH_CONFIGURED, serverApi } from './push'

/**
 * Whoop, through the Hub server (it keeps the Whoop sign-in and talks to Whoop's API).
 * The latest summary is kept on the device so the hub still shows it offline.
 */

export interface WhoopWorkout {
  id: string
  sport: string
  /** ISO times */
  start: string
  end: string
  strain: number
  avgHr?: number
  maxHr?: number
  kcal?: number
}

export interface WhoopSummary {
  /** false: Whoop isn't linked yet. */
  connected: boolean
  /** false: the server doesn't have Whoop app keys yet. */
  configured: boolean
  /** `date` fields are ISO times from Whoop (use dayKeyOf for the day). */
  recovery?: { score: number; hrv: number; rhr: number; spo2?: number; skinTemp?: number; date: string }
  sleep?: { performance?: number; hours: number; efficiency?: number; needHours?: number; date: string }
  /** Today's (current cycle's) strain */
  strain?: { score: number; kcal?: number; avgHr?: number; date: string }
  /** Recent workouts, newest first */
  workouts: WhoopWorkout[]
  /** ms since epoch */
  updatedAt: number
}

const EMPTY: WhoopSummary = { connected: false, configured: true, workouts: [], updatedAt: 0 }
const KEY = 'whoop-cache'
/** A few weeks of daily recovery, HRV and resting heart rate, for "compared with your usual". */
export const HISTORY_KEY = 'whoop-history'
const STALE = 15 * 60_000

let fetching: Promise<WhoopSummary> | null = null

/** One request at a time: the hub square and the Whoop tab share it. */
export function fetchWhoop(): Promise<WhoopSummary> {
  fetching ??= (async () => {
    try {
      const data = await serverApi<WhoopSummary>('/whoop/summary')
      await db.kv.put({ key: KEY, value: data })
      await remember(data)
      return data
    } finally {
      fetching = null
    }
  })()
  return fetching
}

/** Keeps the day's recovery in the history (one entry per day). */
async function remember(data: WhoopSummary): Promise<void> {
  const r = data.recovery
  const date = dayKeyOf(r?.date)
  if (!r || !date || !(r.hrv > 0) || !(r.rhr > 0)) return
  await db.transaction('rw', db.kv, async () => {
    const history = ((await db.kv.get(HISTORY_KEY))?.value as WhoopDay[] | undefined) ?? []
    await db.kv.put({ key: HISTORY_KEY, value: addToHistory(history, { date, recovery: r.score, hrv: r.hrv, rhr: r.rhr }) })
  })
}

/** Drops the saved summary, so the next look asks the server again. */
export function forgetWhoopCache(): Promise<void> {
  return db.kv.delete(KEY)
}

/** Opens Whoop's sign-in page; it comes back to Hub when done. */
export async function connectWhoop(): Promise<void> {
  const { url } = await serverApi<{ url: string }>('/whoop/start', 'POST', { returnTo: location.origin + location.pathname })
  // Fetch fresh numbers when you come back.
  await db.kv.put({ key: KEY, value: EMPTY })
  location.href = url
}

export async function disconnectWhoop(): Promise<void> {
  await serverApi('/whoop', 'DELETE')
  await db.kv.put({ key: KEY, value: EMPTY })
  await db.kv.delete(HISTORY_KEY)
}

/** Calls `retry` when the connection comes back or the app is opened again. Returns the way to stop. */
export function onBackAgain(retry: () => void): () => void {
  const again = () => {
    if (document.visibilityState === 'visible') retry()
  }
  window.addEventListener('online', again)
  document.addEventListener('visibilitychange', again)
  return () => {
    window.removeEventListener('online', again)
    document.removeEventListener('visibilitychange', again)
  }
}

/**
 * The latest Whoop numbers: cached ones straight away, refreshed from the server when
 * older than 15 minutes (and on refresh()). With `enabled` false (Whoop turned off in
 * your profile) it never asks the server.
 */
export function useWhoop(enabled = true): {
  data: WhoopSummary
  loading: boolean
  error: string
  available: boolean
  refresh: () => Promise<void>
} {
  const [data, , loaded] = useSetting<WhoopSummary>(KEY, EMPTY)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (!enabled || !PUSH_CONFIGURED || !navigator.onLine) return
    setLoading(true)
    setError('')
    try {
      await fetchWhoop()
    } catch (e) {
      setError(serverErrorMessage(e, t('Couldn’t load Whoop.')))
    } finally {
      setLoading(false)
    }
  }, [enabled])

  // Only once the cached copy has loaded (until then it looks empty, so always stale).
  const stale = loaded && Date.now() - data.updatedAt > STALE
  useEffect(() => {
    if (stale) void refresh()
  }, [stale, refresh])
  // Still stale after being offline or an error: try again, or it would wait for a remount.
  useEffect(() => {
    if (stale) return onBackAgain(() => void refresh())
  }, [stale, refresh])

  return { data, loading, error, available: PUSH_CONFIGURED && enabled, refresh }
}
