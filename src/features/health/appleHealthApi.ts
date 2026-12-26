import { db, getOwnMany, putOwn } from '../../db'
import { getPref, setPref, usePref } from '../../lib/prefs'
import { serverApi } from '../../lib/push'
import type { HealthDay } from '../../types'
import { healthDayId, mergeHealthDays, dayOf, type PendingDay } from './appleHealth'

/**
 * The Apple Health link on the Hub server. The link itself stays on the device that made
 * it (in this browser's storage, so it's never synced or put in a backup).
 */

export interface AppleHealthPrefs {
  /** A link exists, so devices pick up waiting days. */
  on: boolean
  /** When the current link was made (ms): an older copy on another device is no longer shown */
  made?: number
  /** Last time days were saved (ms), and how many */
  lastAt?: number
  lastDays?: number
}

export const DEFAULT_APPLE_HEALTH: AppleHealthPrefs = { on: false }
const PREF = 'applehealth'
const LINK_KEY = 'hub-health-link'
const MADE_KEY = 'hub-health-link-made'

export function useAppleHealthPrefs() {
  return usePref<AppleHealthPrefs>(PREF, DEFAULT_APPLE_HEALTH)
}

/** This device's copy of the link, and when it was made. */
export function savedHealthLink(): { url: string; made?: number } {
  try {
    const made = localStorage.getItem(MADE_KEY)
    return { url: localStorage.getItem(LINK_KEY) ?? '', made: made ? Number(made) : undefined }
  } catch {
    return { url: '' }
  }
}

function keepLink(url: string, made?: number) {
  try {
    if (url) localStorage.setItem(LINK_KEY, url)
    else localStorage.removeItem(LINK_KEY)
    if (made) localStorage.setItem(MADE_KEY, String(made))
    else localStorage.removeItem(MADE_KEY)
  } catch {
    /* private mode: the link just isn't remembered */
  }
}

/** After signing out: the next person to use this device mustn't be shown the link. */
export function forgetHealthLink() {
  keepLink('')
}

export async function createHealthLink(): Promise<{ url: string; made: number }> {
  const { url } = await serverApi<{ url: string }>('/health-link', 'POST')
  const made = Date.now()
  keepLink(url, made)
  await setPref<AppleHealthPrefs>(PREF, { on: true, made })
  return { url, made }
}

export async function removeHealthLink(): Promise<void> {
  await serverApi('/health-link', 'DELETE')
  keepLink('')
  await setPref<AppleHealthPrefs>(PREF, { on: false })
}

let pulling: Promise<number> | null = null

/** Saves days waiting on the server to Health. Returns how many days changed. */
export function pullHealthDays(): Promise<number> {
  pulling ??= (async () => {
    try {
      const pending = await serverApi<PendingDay[]>('/health-days')
      if (!pending.length) return 0
      const ids = [...new Set(pending.map((p) => healthDayId(dayOf(p))))]
      const saved = await getOwnMany(db.healthDays, ids)
      const existing = new Map(saved.filter((d): d is HealthDay => !!d).map((d) => [d.id, d]))
      const rows = mergeHealthDays(pending, existing, Date.now())
      await putOwn(db.healthDays, rows)
      await serverApi('/health-days/ack', 'POST', { ids: pending.map((p) => p.id) })
      await setPref<AppleHealthPrefs>(PREF, { lastAt: Date.now(), lastDays: rows.length })
      return rows.length
    } finally {
      pulling = null
    }
  })()
  return pulling
}

const EVERY = 10 * 60_000
let lastTry = 0

/** Picks up waiting days now and then (at most every 10 minutes) while Health is open. */
export async function pullHealthIfDue(): Promise<void> {
  if (!navigator.onLine || Date.now() - lastTry < EVERY) return
  lastTry = Date.now()
  const prefs = await getPref<AppleHealthPrefs>(PREF, DEFAULT_APPLE_HEALTH)
  if (!prefs.on) return
  await pullHealthDays().catch((e: unknown) => console.warn('Apple Health:', e))
}
