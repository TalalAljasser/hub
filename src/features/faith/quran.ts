import { addDays } from 'date-fns'
import { LANG } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import { privateId } from '../../lib/privateId'
import type { QuranLog } from '../../types'

/** Pages in the standard Madinah mushaf. */
export const MUSHAF_PAGES = 604

export type TextSize = 's' | 'm' | 'l' | 'xl'

/** Where you were reading in Hub's reader. */
export interface ReadingSpot {
  surah: number
  ayah: number
  /** When (ms) */
  at: number
}

export interface QuranPrefs {
  dailyPages: number
  /** Translation shown under the Arabic ('' = Arabic only) */
  translation: string
  reciter: string
  size: TextSize
  last?: ReadingSpot
}

/** In Arabic the reader shows the Arabic alone until a translation is picked. */
export const DEFAULT_QURAN: QuranPrefs = { dailyPages: 4, translation: LANG === 'ar' ? '' : 'en.sahih', reciter: 'ar.alafasy', size: 'm' }

export interface Bookmark {
  surah: number
  ayah: number
  at: number
}

export const BOOKMARKS_KEY = 'quran-bookmarks'
export interface BookmarkPrefs {
  items: Bookmark[]
}
export const DEFAULT_BOOKMARKS: BookmarkPrefs = { items: [] }

/** Bookmarks after adding or removing one, newest first. */
export function toggleBookmark(items: Bookmark[], surah: number, ayah: number, now = Date.now()): Bookmark[] {
  const has = items.some((b) => b.surah === surah && b.ayah === ayah)
  if (has) return items.filter((b) => !(b.surah === surah && b.ayah === ayah))
  return [{ surah, ayah, at: now }, ...items].slice(0, 200)
}

/** Bookmarks with a removed one put back in its place (newest first), the rest as they are. */
export function restoreBookmark(items: Bookmark[], mark: Bookmark): Bookmark[] {
  if (items.some((b) => b.surah === mark.surah && b.ayah === mark.ayah)) return items
  return [...items, mark].sort((a, b) => b.at - a.at).slice(0, 200)
}

/**
 * Where "Continue" opens: the reader's last spot, unless the page tracker moved on
 * since (e.g. reading from a printed mushaf), then the start of that page.
 */
export function continueSpot(
  last: ReadingSpot | undefined,
  tracker: { page: number; at: number } | undefined,
  pageOf: (surah: number, ayah: number) => number,
  pageStart: (page: number) => { surah: number; ayah: number },
): { surah: number; ayah: number; page: number } | null {
  const fromReader = last ? { surah: last.surah, ayah: last.ayah, page: pageOf(last.surah, last.ayah) } : null
  if (tracker && (!last || tracker.at > last.at) && (!fromReader || tracker.page !== fromReader.page)) {
    return { ...pageStart(tracker.page), page: tracker.page }
  }
  return fromReader
}

/** One log per day; private (see lib/privateId.ts). */
export const quranLogId = (date: string) => privateId(`q-${date}`)

type Reading = Pick<QuranLog, 'pages' | 'lastPage'>

export type ReadingChange = { add: number } | { reached: number } | { move: number }

/** Pages that marking `reached` would count today (0 when it goes backwards). */
export function pagesIfReached(today: Reading | undefined, before: number | undefined, reached: number): number {
  return Math.max(0, applyReading(today, before, { reached }).pages - (today?.pages ?? 0))
}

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

/** The most pages in a day taken as reading past the end; more than that is a corrected page. */
const WRAP_MOST = 100

/**
 * Today's reading after a change. `today` is today's log so far; `before` is the
 * page reached before today (if known).
 * - `add`: read (or un-read, if negative) some pages; the page reached moves along.
 * - `reached`: set the page reached; today's pages become the difference from
 *   where today started, when that is known.
 * - `move`: just move your place (e.g. starting somewhere new); pages read stay as they are.
 */
export function applyReading(
  today: Reading | undefined,
  before: number | undefined,
  change: ReadingChange,
): { pages: number; lastPage?: number } {
  const pages = today?.pages ?? 0
  if ('move' in change) return { pages, lastPage: Math.min(MUSHAF_PAGES, Math.max(1, Math.round(change.move) || 1)) }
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
  // Where today's reading started: the day before's page, or worked back from today's log
  // (they differ once you've jumped elsewhere today). The smaller forward count wins.
  const starts = [before, today?.lastPage !== undefined ? today.lastPage - pages : undefined]
  const deltas = starts
    .filter((s) => s !== undefined)
    .map((s) => {
      const d = reached - s
      // From the last pages round to the first: the end of one khatma and the start of the next.
      return d < 0 && d + MUSHAF_PAGES <= WRAP_MOST ? d + MUSHAF_PAGES : d
    })
    .filter((d) => d > 0)
  return { pages: deltas.length ? Math.min(...deltas) : pages, lastPage: reached }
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
