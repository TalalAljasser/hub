import { addDays } from 'date-fns'
import { msg } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { PrayerKey, PrayerTime } from '../../lib/prayer'
import { privateId } from '../../lib/privateId'
import type { PrayerLog, PrayerMark, PrayerName } from '../../types'

/** The five daily prayers, in order. */
export const PRAYERS: PrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']

/** English, marked with msg(): show with t() (or prayerName in labels.ts). */
export const PRAYER_LABELS: Record<PrayerName, string> = {
  fajr: msg('Fajr'),
  dhuhr: msg('Dhuhr'),
  asr: msg('Asr'),
  maghrib: msg('Maghrib'),
  isha: msg('Isha'),
}

export const MARKS: PrayerMark[] = ['ontime', 'late', 'missed', 'qada']

/** English, marked with msg(): show with t(). */
export const MARK_LABELS: Record<PrayerMark, string> = {
  ontime: msg('On time'),
  late: msg('Late'),
  missed: msg('Missed'),
  qada: msg('Made up'),
}

/** One log per day; private (see lib/privateId.ts). */
export const prayerLogId = (date: string) => privateId(`p-${date}`)

/** Prayers owed from before you started logging, and how many of those you've made up (synced). */
export interface QadaPrefs {
  backlog: number
  madeUp: number
}

export const QADA_KEY = 'qada'
export const DEFAULT_QADA: QadaPrefs = { backlog: 0, madeUp: 0 }

/** A day's log after marking one prayer; `mark` null clears it. */
export function withMark(log: PrayerLog | undefined, date: string, prayer: PrayerName, mark: PrayerMark | null, now = Date.now()): PrayerLog {
  const marks = { ...log?.marks }
  if (mark) marks[prayer] = mark
  else delete marks[prayer]
  return { id: prayerLogId(date), date, marks, updatedAt: now }
}

function byDate(logs: PrayerLog[]): Map<string, PrayerLog['marks']> {
  return new Map(logs.map((l) => [l.date, l.marks ?? {}]))
}

/** All five marked on time. */
export function allOnTime(marks: PrayerLog['marks'] | undefined): boolean {
  return !!marks && PRAYERS.every((p) => marks[p] === 'ontime')
}

/**
 * Days in a row with all five prayers on time. Today counts once all five are in;
 * until then the streak runs from yesterday, unless today already has one that wasn't
 * on time.
 */
export function onTimeStreak(logs: PrayerLog[], today: string): number {
  const by = byDate(logs)
  let d = fromKey(today)
  const todays = by.get(today)
  if (!allOnTime(todays)) {
    if (todays && PRAYERS.some((p) => todays[p] && todays[p] !== 'ontime')) return 0
    d = addDays(d, -1)
  }
  let n = 0
  while (allOnTime(by.get(toKey(d)))) {
    n++
    d = addDays(d, -1)
  }
  return n
}

/** Missed prayers not made up yet, oldest first. */
export function missedPrayers(logs: PrayerLog[]): { date: string; prayer: PrayerName }[] {
  return [...logs]
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap((l) => PRAYERS.filter((p) => l.marks?.[p] === 'missed').map((prayer) => ({ date: l.date, prayer })))
}

export interface QadaStatus {
  /** Still to make up: missed prayers in the log plus the backlog */
  owed: number
  /** Missed in the log */
  missed: number
  /** From before logging */
  backlog: number
  /** Made up so far (logged ones and backlog ones) */
  madeUp: number
}

export function qadaStatus(logs: PrayerLog[], prefs: QadaPrefs): QadaStatus {
  let missed = 0
  let qada = 0
  for (const l of logs) {
    for (const p of PRAYERS) {
      if (l.marks?.[p] === 'missed') missed++
      else if (l.marks?.[p] === 'qada') qada++
    }
  }
  const backlog = Math.max(0, Math.round(prefs.backlog) || 0)
  return { owed: missed + backlog, missed, backlog, madeUp: qada + Math.max(0, Math.round(prefs.madeUp) || 0) }
}

/** What "made one up" changes: the oldest missed prayer in the log, else one off the backlog. */
export function nextMakeUp(logs: PrayerLog[], prefs: QadaPrefs): { kind: 'log'; date: string; prayer: PrayerName } | { kind: 'backlog' } | null {
  const first = missedPrayers(logs)[0]
  if (first) return { kind: 'log', ...first }
  return prefs.backlog > 0 ? { kind: 'backlog' } : null
}

export type DayStatus = 'ontime' | 'complete' | 'partial' | 'empty'

/** How a day went: all on time, all five prayed (some late or made up), some marked, or nothing. */
export function dayStatus(marks: PrayerLog['marks'] | undefined): DayStatus {
  if (!marks || PRAYERS.every((p) => !marks[p])) return 'empty'
  if (allOnTime(marks)) return 'ontime'
  if (PRAYERS.every((p) => marks[p] && marks[p] !== 'missed')) return 'complete'
  return 'partial'
}

/** `n` days ending on `end`, oldest first, with each day's marks. */
export function daysOf(logs: PrayerLog[], end: string, n = 7): { date: string; marks: PrayerLog['marks'] }[] {
  const by = byDate(logs)
  const last = fromKey(end)
  return Array.from({ length: n }, (_, i) => {
    const date = toKey(addDays(last, i - (n - 1)))
    return { date, marks: by.get(date) ?? {} }
  })
}

/** Counts of each mark over some days. */
export function markCounts(days: { marks: PrayerLog['marks'] }[]): Record<PrayerMark, number> {
  const out: Record<PrayerMark, number> = { ontime: 0, late: 0, missed: 0, qada: 0 }
  for (const d of days) for (const p of PRAYERS) if (d.marks?.[p]) out[d.marks[p]!]++
  return out
}

/**
 * The Today card's lines: all five prayers even when a time can't be worked out (no
 * location, or far north in summer), and sunrise only when there is one.
 */
export function todayRows(times: PrayerTime[] | null): { key: PrayerKey; time: Date | null; isPrayer: boolean }[] {
  return (['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'] as const)
    .map((key) => ({ key, time: times?.find((p) => p.key === key)?.time ?? null, isPrayer: key !== 'sunrise' }))
    .filter((p) => p.isPrayer || p.time)
}

/**
 * Whether a prayer on today's card is still to come. An Isha that falls after midnight
 * opens with Maghrib: by its own time the card has already moved on to the next day.
 */
export function notYet(key: PrayerKey, time: Date | null, maghrib: Date | null, today: string, now: Date): boolean {
  if (!time || time <= now) return false
  return !(key === 'isha' && toKey(time) > today && maghrib !== null && maghrib <= now)
}
