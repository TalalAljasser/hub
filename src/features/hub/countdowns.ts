import { differenceInCalendarDays, isValid } from 'date-fns'
import { formatNumber, t, tn } from '../../i18n'
import { fromKey } from '../../lib/dates'
import type { Countdown } from '../../types'
import { hhmmToMin } from './time'

/** Whole days from today to the countdown's date (negative once it's passed). */
export function daysUntil(c: Pick<Countdown, 'date'>, today: string): number {
  const d = fromKey(c.date)
  const t = fromKey(today)
  if (!isValid(d) || !isValid(t)) return NaN
  return differenceInCalendarDays(d, t)
}

/** Minutes until a countdown with a time, from `now`; null without a time. */
export function minutesUntil(c: Pick<Countdown, 'date' | 'time'>, now: Date): number | null {
  if (!c.time) return null
  const mins = hhmmToMin(c.time)
  const d = fromKey(c.date)
  if (!Number.isFinite(mins) || !isValid(d)) return null
  d.setHours(Math.floor(mins / 60), mins % 60, 0, 0)
  return Math.round((d.getTime() - now.getTime()) / 60000)
}

/** A count as shown, in the app's digits (no thousands separator, so 1200 stays 1200). */
const num = (n: number) => formatNumber(n, { useGrouping: false })

/** The big number and its word: { value: '12', unit: 'days' }, or { value: 'Today' }. */
export function countdownParts(c: Pick<Countdown, 'date' | 'time'>, today: string, now: Date): { value: string; unit?: string; past: boolean } {
  const days = daysUntil(c, today)
  if (!Number.isFinite(days)) return { value: '–', past: false }
  if (days < 0) return { value: num(-days), unit: tn(-days, 'day ago', 'days ago'), past: true }
  if (days === 0) {
    const m = minutesUntil(c, now)
    if (m !== null && m > 0) {
      if (m < 60) return { value: num(m), unit: tn(m, 'min', 'min'), past: false }
      const h = Math.floor(m / 60)
      return { value: num(h), unit: tn(h, 'hour', 'hours'), past: false }
    }
    return { value: t('Today'), past: false }
  }
  return { value: num(days), unit: tn(days, 'day', 'days'), past: false }
}

/** "in 12 days", "tomorrow", "today", "3 days ago". */
export function countdownWords(c: Pick<Countdown, 'date' | 'time'>, today: string, now: Date): string {
  const days = daysUntil(c, today)
  if (!Number.isFinite(days)) return ''
  if (days === 0) {
    const m = minutesUntil(c, now)
    if (m !== null && m > 0) return m < 60 ? tn(m, 'in {n} min', 'in {n} min') : tn(Math.floor(m / 60), 'in {n} hr', 'in {n} hr')
    return t('today')
  }
  if (days === 1) return t('tomorrow')
  if (days === -1) return t('yesterday')
  return days > 0 ? tn(days, 'in {n} day', 'in {n} days') : tn(-days, '{n} day ago', '{n} days ago')
}

/** Pinned first, then the soonest; ones that have passed go last (most recent first). */
export function sortCountdowns<T extends Pick<Countdown, 'date' | 'pinned' | 'title'>>(list: T[], today: string): T[] {
  return [...list].sort((a, b) => {
    const pa = a.date < today ? 1 : 0
    const pb = b.date < today ? 1 : 0
    if (pa !== pb) return pa - pb
    if (!pa && a.pinned !== b.pinned) return b.pinned - a.pinned
    if (a.date !== b.date) return pa ? (a.date < b.date ? 1 : -1) : a.date < b.date ? -1 : 1
    return a.title.localeCompare(b.title)
  })
}

/** What shows on the hub: pinned ones still to come (or today/yesterday). */
export function pinnedOnHub<T extends Pick<Countdown, 'date' | 'pinned' | 'title'>>(list: T[], today: string): T[] {
  return sortCountdowns(
    list.filter((c) => c.pinned && daysUntil(c, today) >= -1),
    today,
  )
}
