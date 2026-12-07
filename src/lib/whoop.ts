import { useCallback, useEffect, useState } from 'react'
import { db } from '../db'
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
const STALE = 15 * 60_000

export async function fetchWhoop(): Promise<WhoopSummary> {
  const data = await serverApi<WhoopSummary>('/whoop/summary')
  await db.kv.put({ key: KEY, value: data })
  return data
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
}

/**
 * The latest Whoop numbers: cached ones straight away, refreshed from the server when
 * older than 15 minutes (and on refresh()).
 */
export function useWhoop(): {
  data: WhoopSummary
  loading: boolean
  error: string
  available: boolean
  refresh: () => Promise<void>
} {
  const [data] = useSetting<WhoopSummary>(KEY, EMPTY)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (!PUSH_CONFIGURED || !navigator.onLine) return
    setLoading(true)
    setError('')
    try {
      await fetchWhoop()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load Whoop.')
    } finally {
      setLoading(false)
    }
  }, [])

  const stale = Date.now() - data.updatedAt > STALE
  useEffect(() => {
    if (stale) void refresh()
  }, [stale, refresh])

  return { data, loading, error, available: PUSH_CONFIGURED, refresh }
}
