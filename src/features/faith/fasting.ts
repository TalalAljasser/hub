import { addDays } from 'date-fns'
import { msg } from '../../i18n'
import { hijriMonth, toKey } from '../../lib/dates'
import { privateId } from '../../lib/privateId'
import type { Fast } from '../../types'

export interface FastingPrefs {
  /** Make-up (qada) fasts owed in total */
  owed: number
}

export const DEFAULT_FASTING: FastingPrefs = { owed: 0 }

/** One fast per day; private (see lib/privateId.ts). */
export const fastId = (date: string) => privateId(`f-${date}`)

/** English, marked with msg(): show with t(). */
export const FAST_LABELS: Record<Fast['kind'], string> = {
  ramadan: msg('Ramadan'),
  makeup: msg('Make-up'),
  voluntary: msg('Voluntary'),
}

const dayFmt = (() => {
  try {
    return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric' })
  } catch {
    return null
  }
})()

/** Day of the Hijri month (1-30), or null if the calendar isn't available. */
export function hijriDay(d: Date): number | null {
  if (!dayFmt) return null
  const part = dayFmt.formatToParts(d).find((p) => p.type === 'day')
  return part ? Number(part.value) : null
}

export const isRamadan = (d: Date) => hijriMonth(d) === 9

/** Every day of the Ramadan `d` falls in, as yyyy-MM-dd with its Hijri day; empty outside Ramadan. */
export function ramadanDays(d: Date): { date: string; day: number }[] {
  if (!isRamadan(d)) return []
  // Noon avoids daylight-saving edge cases at midnight.
  let start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)
  for (let i = 0; i < 30 && isRamadan(addDays(start, -1)); i++) start = addDays(start, -1)
  const days: { date: string; day: number }[] = []
  for (let cur = start, i = 0; i < 30 && isRamadan(cur); i++, cur = addDays(cur, 1)) {
    days.push({ date: toKey(cur), day: hijriDay(cur) ?? i + 1 })
  }
  return days
}

/** Make-up fasts still owed: what's owed minus every make-up fast logged. */
export function makeupRemaining(owed: number, fasts: Pick<Fast, 'kind'>[]): number {
  const done = fasts.filter((f) => f.kind === 'makeup').length
  return Math.max(0, owed - done)
}

export type FastPhase = 'suhoor' | 'fasting' | 'evening'

/**
 * Where the day is for someone fasting: before Fajr (suhoor), between Fajr and
 * Maghrib (fasting), or after Maghrib (evening, counting down to tomorrow's Fajr).
 */
export function fastingPhase(
  now: Date,
  today: { fajr: Date; maghrib: Date },
  tomorrowFajr: Date,
): { phase: FastPhase; next: Date; label: string } {
  if (now < today.fajr) return { phase: 'suhoor', next: today.fajr, label: msg('Suhoor ends') }
  if (now < today.maghrib) return { phase: 'fasting', next: today.maghrib, label: msg('Iftar') }
  return { phase: 'evening', next: tomorrowFajr, label: msg('Suhoor ends') }
}

/** On the eve of Eid there's no suhoor to count down to: tomorrow isn't a fasting day. */
export const noSuhoor = (phase: FastPhase, now: Date) => phase === 'evening' && !isRamadan(addDays(now, 1))

/**
 * The kind the log form starts on: what that day already holds, else make-up while some
 * are owed. (So logging the last owed one doesn't flip the form and offer to replace it.)
 */
export function defaultFastKind(logged: Fast['kind'] | undefined, remaining: number): 'makeup' | 'voluntary' {
  if (logged && logged !== 'ramadan') return logged
  return remaining > 0 ? 'makeup' : 'voluntary'
}
