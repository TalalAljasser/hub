import { addDays } from 'date-fns'
import { fromKey, toKey } from '../../lib/dates'
import { privateId } from '../../lib/privateId'
import type { HealthDay } from '../../types'

/**
 * Apple Health through an iPhone Shortcut: the Shortcut posts a day's numbers to a secret
 * link on the Hub server; the app picks them up and keeps them as HealthDay rows.
 */

/** A day waiting on the server (see server/src/health.ts). */
export interface PendingDay {
  id: string
  /** yyyy-MM-dd as the Shortcut sent it; null = the day it arrived */
  date: string | null
  steps?: number
  activeKcal?: number
  weightKg?: number
  restingHr?: number
  sleepHours?: number
  /** When it arrived, ms */
  at: number
}

export const FIELDS = ['steps', 'activeKcal', 'weightKg', 'restingHr', 'sleepHours'] as const
export type HealthField = (typeof FIELDS)[number]

/** One row per day; private (see lib/privateId.ts). */
export const healthDayId = (date: string) => privateId(`hd-${date}`)

/** The day a pending entry belongs to: its own date, or the local day it arrived. */
export function dayOf(p: Pick<PendingDay, 'date' | 'at'>): string {
  return p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : toKey(new Date(p.at))
}

/**
 * Pending entries merged into the days already saved: a newer number replaces an older
 * one, numbers it didn't send are kept. In the order they arrived.
 */
export function mergeHealthDays(pending: PendingDay[], existing: Map<string, HealthDay>, now: number): HealthDay[] {
  const out = new Map<string, HealthDay>()
  for (const p of [...pending].sort((a, b) => a.at - b.at)) {
    const date = dayOf(p)
    const id = healthDayId(date)
    const base = out.get(id) ?? existing.get(id) ?? { id, date, source: 'apple' as const, updatedAt: now }
    const next: HealthDay = { ...base, source: 'apple', updatedAt: now }
    for (const f of FIELDS) {
      const v = p[f]
      if (typeof v === 'number' && Number.isFinite(v)) next[f] = v
    }
    out.set(id, next)
  }
  return [...out.values()]
}

/** The last `n` days up to `today`, with each day's value (null when missing), oldest first. */
export function series(days: HealthDay[], field: HealthField, today: string, n: number): { date: string; value: number | null }[] {
  const by = new Map(days.map((d) => [d.date, d]))
  return Array.from({ length: n }, (_, i) => {
    const date = toKey(addDays(fromKey(today), i - n + 1))
    const v = by.get(date)?.[field]
    return { date, value: typeof v === 'number' ? v : null }
  })
}

/** Average of the numbers there are (null when none). */
export function average(values: (number | null)[]): number | null {
  const xs = values.filter((v): v is number => typeof v === 'number')
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null
}

/** Change in weight over the period: last minus first weigh-in (null with fewer than two). */
export function weightChange(points: { value: number | null }[]): number | null {
  const xs = points.map((p) => p.value).filter((v): v is number => typeof v === 'number')
  return xs.length >= 2 ? Math.round((xs[xs.length - 1] - xs[0]) * 10) / 10 : null
}
