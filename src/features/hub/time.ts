import { differenceInCalendarDays, isValid } from 'date-fns'
import { t, tn } from '../../i18n'
import { formatDate, formatTime, fromKey } from '../../lib/dates'

/* Small time helpers shared by the Now card and the day timeline. */

/** Minutes since midnight. */
export function minutesOf(d: Date): number {
  return d.getHours() * 60 + d.getMinutes()
}

/** 'HH:mm' -> minutes since midnight (NaN for bad input). */
export function hhmmToMin(t: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t)
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
}

/** Minutes since midnight -> 'HH:mm' (clamped to the day). */
export function minToHhmm(min: number): string {
  const v = Math.max(0, Math.min(23 * 60 + 59, Math.round(min)))
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`
}

/**
 * "in 12 min", "in 1 hr", "in 1 hr 20 min", "now". (Arabic counts each part with its
 * own plural, and after "in" (بعد) the words change form, so these have their own lines.)
 */
export function inWords(mins: number): string {
  const m = Math.max(0, Math.round(mins))
  if (m < 1) return t('now')
  if (m < 60) return tn(m, 'in {n} min', 'in {n} min')
  const h = Math.floor(m / 60)
  const r = m % 60
  const hours = tn(h, 'in {n} hr', 'in {n} hr')
  return r ? tn(r, '{hours} {n} min', '{hours} {n} min', { hours }) : hours
}

/** A length of time: "45 min", "2 hr", "1 hr 30 min". */
export function lengthWords(mins: number): string {
  const m = Math.max(0, Math.round(mins))
  if (m < 60) return tn(m, '{n} min', '{n} min')
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? tn(h, '{n} hr {minutes}', '{n} hr {minutes}', { minutes: tn(r, '{n} min', '{n} min') }) : tn(h, '{n} hr', '{n} hr')
}

/** A formatter for 'HH:mm', so tests can pin the output. */
export type TimeFmt = (hhmm: string) => string

export const defaultFmt: TimeFmt = formatTime

/** "yesterday", "Monday", "3 Dec" (or "Dec 3": the device's own order) for a past day key. */
export function pastDayWords(key: string, now: Date): string {
  const d = fromKey(key)
  if (!isValid(d)) return t('earlier')
  const diff = differenceInCalendarDays(now, d)
  if (diff <= 0) return t('today')
  if (diff === 1) return t('yesterday')
  if (diff < 7) return formatDate(d, { weekday: 'long' })
  return formatDate(d, { day: 'numeric', month: 'short' })
}
