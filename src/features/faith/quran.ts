import { addDays } from 'date-fns'
import { fromKey, toKey } from '../../lib/dates'
import type { QuranLog } from '../../types'

/** Pages in the standard Madinah mushaf. */
export const MUSHAF_PAGES = 604

export interface QuranPrefs {
  dailyPages: number
}

export const DEFAULT_QURAN: QuranPrefs = { dailyPages: 4 }

export const quranLogId = (date: string) => `q-${date}`

type Reading = Pick<QuranLog, 'pages' | 'lastPage'>

/** Keep a page number inside the mushaf, wrapping into the next khatma after page 604. */
function wrapPage(p: number): number {
  return ((((p - 1) % MUSHAF_PAGES) + MUSHAF_PAGES) % MUSHAF_PAGES) + 1
}

/** The furthest page reached (by date) on or before `date`; strictly before when `before` is true. */
export function lastKnownPage(logs: QuranLog[], date?: string, before = false): number | undefined {
  let best: QuranLog | undefined
  for (const l of logs) {
    if (l.lastPage === undefined) continue
    if (date && (before ? l.date >= date : l.date > date)) continue
    if (!best || l.date > best.date) best = l
  }
  return best?.lastPage
}

/**
 * Today's reading after a change. `today` is today's log so far; `before` is the
 * page reached before today (if known).
 * - `add`: read (or un-read, if negative) some pages; the page reached moves along.
 * - `reached`: set the page reached; today's pages become the difference from
 *   where today started, when that is known.
 */
export function applyReading(
  today: Reading | undefined,
  before: number | undefined,
  change: { add: number } | { reached: number },
): { pages: number; lastPage?: number } {
  const pages = today?.pages ?? 0
  if ('add' in change) {
    // Never below zero pages for the day.
    const n = Math.max(-pages, Math.round(change.add))
    // With no page on record yet, assume reading from the start of the mushaf.
    const base = today?.lastPage ?? before ?? 0
    let lastPage: number | undefined
    const target = base + n
    if (n >= 0) lastPage = target === 0 ? undefined : wrapPage(target)
    // Taking pages away: back past page 1 means back into the last khatma when there was
    // reading before today, otherwise back to nothing read yet (0%).
    else if (target >= 1) lastPage = target
    else lastPage = before !== undefined ? wrapPage(target) : undefined
    return { pages: pages + n, lastPage }
  }
  const reached = Math.min(MUSHAF_PAGES, Math.max(1, Math.round(change.reached)))
  // Where today's reading started: the day before's page, or worked back from today's log.
  const start = before ?? (today?.lastPage !== undefined ? today.lastPage - pages : undefined)
  const delta = start !== undefined ? reached - start : 0
  return { pages: delta > 0 ? delta : pages, lastPage: reached }
}

/** 0-100, how far through the mushaf. */
export function khatmaPercent(lastPage: number | undefined): number {
  if (!lastPage) return 0
  return Math.round((Math.min(lastPage, MUSHAF_PAGES) / MUSHAF_PAGES) * 1000) / 10
}

/** Pages read per day, keyed by date. */
function pagesByDate(logs: QuranLog[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const l of logs) m.set(l.date, (m.get(l.date) ?? 0) + (l.pages || 0))
  return m
}

/**
 * Consecutive days with some reading. Today counts if read; if not (yet), the
 * streak runs back from yesterday, so it isn't lost until the day is over.
 */
export function quranStreak(logs: QuranLog[], today: string): number {
  const by = pagesByDate(logs)
  let d = fromKey(today)
  if (!((by.get(today) ?? 0) > 0)) d = addDays(d, -1)
  let n = 0
  while ((by.get(toKey(d)) ?? 0) > 0) {
    n++
    d = addDays(d, -1)
  }
  return n
}

/** The last `n` days, oldest first, with pages read on each. */
export function lastDays(logs: QuranLog[], today: string, n = 7): { date: string; pages: number }[] {
  const by = pagesByDate(logs)
  const end = fromKey(today)
  return Array.from({ length: n }, (_, i) => {
    const date = toKey(addDays(end, i - (n - 1)))
    return { date, pages: by.get(date) ?? 0 }
  })
}
