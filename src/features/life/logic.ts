import { addDays, addMonths, addYears, differenceInCalendarDays } from 'date-fns'
import { t, tn } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import { privateId } from '../../lib/privateId'
import { normalizeDigits } from '../../lib/digits'
import type { ChecklistItem, Cycle, Exam, Expiry, ExpiryKind, JournalEntry, Person, Subscription, Trip } from '../../types'

/* ---------- Days and words ---------- */

/** Whole calendar days from `from` to `to` (both 'yyyy-MM-dd'); negative if `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return differenceInCalendarDays(fromKey(to), fromKey(from))
}

type Unit = 'day' | 'week' | 'month' | 'year'

/** A length of time as a count of the friendliest unit: days, then weeks, months, years. */
function span(days: number): { n: number; unit: Unit } {
  const n = Math.abs(days)
  if (n < 14) return { n, unit: 'day' }
  if (n < 56) return { n: Math.round(n / 7), unit: 'week' }
  const months = Math.round(n / 30.44)
  if (months < 24) return { n: months, unit: 'month' }
  return { n: Math.round(n / 365.25), unit: 'year' }
}

/** A length of time in friendly words: "3 days", "2 weeks", "5 months", "7 years". */
export function spanWords(days: number): string {
  const { n, unit } = span(days)
  if (unit === 'day') return tn(n, '{n} day', '{n} days')
  if (unit === 'week') return tn(n, '{n} week', '{n} weeks')
  if (unit === 'month') return tn(n, '{n} month', '{n} months')
  return tn(n, '{n} year', '{n} years')
}

/** "in 3 days", "in 2 months" (whole phrases, so each language can word them its own way). */
function inWords(days: number): string {
  const { n, unit } = span(days)
  if (unit === 'day') return tn(n, 'in {n} day', 'in {n} days')
  if (unit === 'week') return tn(n, 'in {n} week', 'in {n} weeks')
  if (unit === 'month') return tn(n, 'in {n} month', 'in {n} months')
  return tn(n, 'in {n} year', 'in {n} years')
}

/** "3 days ago", "2 months ago". */
function agoWords(days: number): string {
  const { n, unit } = span(days)
  if (unit === 'day') return tn(n, '{n} day ago', '{n} days ago')
  if (unit === 'week') return tn(n, '{n} week ago', '{n} weeks ago')
  if (unit === 'month') return tn(n, '{n} month ago', '{n} months ago')
  return tn(n, '{n} year ago', '{n} years ago')
}

/** "Today", "Tomorrow", "in 3 days", "in 2 months"; past: "Yesterday", "3 days ago". */
export function whenWords(days: number): string {
  if (days === 0) return t('Today')
  if (days === 1) return t('Tomorrow')
  if (days === -1) return t('Yesterday')
  return days > 0 ? inWords(days) : agoWords(days)
}

/* ---------- Birthdays ---------- */

export function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
}

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** Days in a month (1-12); February has 29 unless a non-leap year is given. */
export function daysInMonth(month: number, year?: number): number {
  if (month === 2 && year !== undefined && !isLeapYear(year)) return 28
  return DAYS_IN_MONTH[month - 1] ?? 31
}

/** Reads 'MM-dd' (e.g. '02-29'); null if it isn't a real day of the year. */
export function parseBirthday(mmdd: string | undefined): { month: number; day: number } | null {
  const m = /^(\d{2})-(\d{2})$/.exec(mmdd ?? '')
  if (!m) return null
  const month = Number(m[1])
  const day = Number(m[2])
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(month)) return null
  return { month, day }
}

export function birthdayKey(month: number, day: number): string {
  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** The date a birthday is celebrated in a given year (29 Feb moves to 28 Feb in non-leap years). */
export function birthdayInYear(mmdd: string, year: number): string | null {
  const b = parseBirthday(mmdd)
  if (!b) return null
  const day = b.month === 2 && b.day === 29 && !isLeapYear(year) ? 28 : b.day
  return `${year}-${birthdayKey(b.month, day)}`
}

export interface NextBirthday {
  /** 'yyyy-MM-dd' of the next celebration (today counts) */
  date: string
  /** 0 = today */
  days: number
  /** Age they turn on that day, if the birth year is known */
  turning?: number
}

/** When someone's next birthday is, counting today. Null if no valid birthday is saved. */
export function nextBirthday(person: Pick<Person, 'birthday' | 'birthYear'>, today: string): NextBirthday | null {
  if (!person.birthday) return null
  const year = Number(today.slice(0, 4))
  let date = birthdayInYear(person.birthday, year)
  if (!date) return null
  if (date < today) date = birthdayInYear(person.birthday, year + 1)!
  const at = Number(date.slice(0, 4))
  const turning = person.birthYear && person.birthYear < at ? at - person.birthYear : undefined
  return { date, days: daysBetween(today, date), turning }
}

/** "Today 🎉", "Tomorrow", "in 3 days". */
export function birthdayWords(days: number): string {
  return days === 0 ? t('Today 🎉') : whenWords(days)
}

/** People with a birthday, soonest first (ties by name). */
export function upcomingBirthdays<P extends Pick<Person, 'name' | 'birthday' | 'birthYear'>>(
  people: P[],
  today: string,
): { person: P; next: NextBirthday }[] {
  const out: { person: P; next: NextBirthday }[] = []
  for (const person of people) {
    const next = nextBirthday(person, today)
    if (next) out.push({ person, next })
  }
  return out.sort((a, b) => a.next.days - b.next.days || a.person.name.localeCompare(b.person.name))
}

/* ---------- Expiries and renewals ---------- */

export type ExpiryStatus = 'expired' | 'soon' | 'ok'

/** Expired (red), within 30 days or inside its reminder window (amber), or fine. */
export function expiryStatus(days: number, remindDays = 30): ExpiryStatus {
  if (days < 0) return 'expired'
  if (days <= Math.max(30, remindDays)) return 'soon'
  return 'ok'
}

/** "Expired 3 days ago", "Expires today", "Expires tomorrow", "Expires in 2 months". */
export function expiryWords(days: number): string {
  if (days < -1) return t('Expired {when}', { when: agoWords(days) })
  if (days === -1) return t('Expired yesterday')
  if (days === 0) return t('Expires today')
  if (days === 1) return t('Expires tomorrow')
  return t('Expires {when}', { when: inWords(days) })
}

/** Moves a date on by `n` cycles (months and years counted from the start, so the 31st stays put where it can). */
export function addCycles(date: string, cycle: Cycle, n: number): string {
  const d = fromKey(date)
  if (cycle === 'weekly') return toKey(addDays(d, 7 * n))
  if (cycle === 'monthly') return toKey(addMonths(d, n))
  return toKey(addYears(d, n))
}

/**
 * A subscription's next renewal on or after today, rolling a stale date forward by its cycle.
 * `day` is the day of the month it renews on, if saved (Money keeps it), so a 31st moved to
 * 28 Feb goes back to the 31st.
 */
export function nextRenewal(next: string, cycle: Cycle, today: string, day?: number): string {
  if (!next || next >= today) return next
  const at = (n: number) => {
    const d = addCycles(next, cycle, n)
    if (cycle === 'weekly' || !day || day <= Number(d.slice(8, 10))) return d
    return `${d.slice(0, 8)}${String(Math.min(day, daysInMonth(Number(d.slice(5, 7)), Number(d.slice(0, 4))))).padStart(2, '0')}`
  }
  let n = 1
  let d = at(n)
  while (d < today && n < 5000) d = at(++n)
  return d
}

/* ---------- Coming up (hub tile) ---------- */

export type ComingKind = 'birthday' | 'expiry' | 'subscription' | 'exam' | 'trip'

export interface ComingItem {
  kind: ComingKind
  id: string
  name: string
  /** 'yyyy-MM-dd' */
  date: string
  days: number
  /** Birthdays: the age they turn */
  turning?: number
  expiryKind?: ExpiryKind
  subscription?: Pick<Subscription, 'amount' | 'currency' | 'cycle'>
}

/** Birthdays, expiries, active subscription renewals, exams and trips in the next `within` days (today included), soonest first. */
export function comingUp(
  data: {
    people?: Person[]
    expiries?: Expiry[]
    subscriptions?: Subscription[]
    exams?: Pick<Exam, 'id' | 'title' | 'date'>[]
    trips?: Pick<Trip, 'id' | 'name' | 'destination' | 'start'>[]
  },
  today: string,
  within = 30,
): ComingItem[] {
  const out: ComingItem[] = []
  const inRange = (days: number) => days >= 0 && days <= within
  for (const p of data.people ?? []) {
    const next = nextBirthday(p, today)
    if (next && inRange(next.days)) {
      out.push({ kind: 'birthday', id: p.id, name: p.name, date: next.date, days: next.days, turning: next.turning })
    }
  }
  for (const e of data.expiries ?? []) {
    const days = daysBetween(today, e.date)
    if (inRange(days)) out.push({ kind: 'expiry', id: e.id, name: e.name, date: e.date, days, expiryKind: e.kind })
  }
  for (const s of data.subscriptions ?? []) {
    if (!s.active || !s.next) continue
    const date = nextRenewal(s.next, s.cycle, today, (s as { renewDay?: number }).renewDay)
    const days = daysBetween(today, date)
    if (inRange(days)) {
      out.push({
        kind: 'subscription',
        id: s.id,
        name: s.name,
        date,
        days,
        subscription: { amount: s.amount, currency: s.currency, cycle: s.cycle },
      })
    }
  }
  for (const x of data.exams ?? []) {
    const days = daysBetween(today, x.date)
    if (inRange(days)) out.push({ kind: 'exam', id: x.id, name: x.title, date: x.date, days })
  }
  for (const t of data.trips ?? []) {
    const days = daysBetween(today, t.start)
    if (inRange(days)) out.push({ kind: 'trip', id: t.id, name: t.name || t.destination, date: t.start, days })
  }
  return out.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name))
}

/** The digits typed into a birth year, Arabic ones included. */
export function yearDigits(typed: string): string {
  return normalizeDigits(typed).replace(/\D/g, '').slice(0, 4)
}

/** Where the Life square opens: the first thing coming up that has a tab in Life (exams don't). */
export function squareParams(items: ComingItem[] | undefined): Record<string, string> | undefined {
  const first = items?.find((i) => i.kind !== 'exam')
  if (!first) return undefined
  if (first.kind === 'birthday') return { tab: 'people' }
  if (first.kind === 'trip') return { tab: 'trips', trip: first.id }
  return { tab: 'renewals' }
}

/* ---------- Journal ---------- */

/** One entry per day; private (see lib/privateId.ts), so everyone who syncs has their own. */
export const journalId = (date: string) => privateId(`j-${date}`)

/** Entries from the same day of the month in earlier months and years, newest first. */
export function onThisDay<E extends Pick<JournalEntry, 'date'>>(entries: E[], today: string): E[] {
  const dd = today.slice(8, 10)
  return entries.filter((e) => e.date < today && e.date.slice(8, 10) === dd).sort((a, b) => b.date.localeCompare(a.date))
}

/** "1 month ago", "3 months ago", "1 year ago", "2 years ago" for an on-this-day entry. */
export function agoLabel(date: string, today: string): string {
  const months = (Number(today.slice(0, 4)) - Number(date.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(date.slice(5, 7))
  if (months > 0 && months % 12 === 0) return tn(months / 12, '{n} year ago', '{n} years ago')
  if (months >= 12) {
    const y = Math.floor(months / 12)
    return t('{years}, {months} ago', { years: tn(y, '{n} year', '{n} years'), months: tn(months % 12, '{n} month', '{n} months') })
  }
  return tn(months, '{n} month ago', '{n} months ago')
}

/** The last `n` days ending today, oldest first, with that day's entry if there is one. */
export function lastDays<E extends Pick<JournalEntry, 'date'>>(entries: E[], today: string, n = 30): { date: string; entry?: E }[] {
  const byDate = new Map(entries.map((e) => [e.date, e]))
  const end = fromKey(today)
  return Array.from({ length: n }, (_, i) => {
    const date = toKey(addDays(end, i - n + 1))
    return { date, entry: byDate.get(date) }
  })
}

/** Days in a row with an entry, ending today (or yesterday, so the streak survives until tonight). */
export function journalStreak(dates: Iterable<string>, today: string): number {
  const set = new Set(dates)
  let d = fromKey(today)
  if (!set.has(today)) d = addDays(d, -1)
  let n = 0
  while (set.has(toKey(d))) {
    n++
    d = addDays(d, -1)
  }
  return n
}

/** First non-empty line of some text. */
export function firstLine(text: string): string {
  return text.split('\n').map((l) => l.trim()).find(Boolean) ?? ''
}

/* ---------- Checklists ---------- */

type Orderable = Pick<ChecklistItem, 'id' | 'done' | 'order' | 'createdAt'>

/** Open items first, then ticked ones; each by their order. */
export function sortItems<T extends Orderable>(items: T[]): T[] {
  return [...items].sort((a, b) => a.done - b.done || a.order - b.order || a.createdAt - b.createdAt)
}

/**
 * Moves an item one place up (-1) or down (+1) among items with the same
 * ticked state. Returns the order changes to save (none if it can't move).
 */
export function moveItem<T extends Orderable>(items: T[], id: string, dir: -1 | 1): { id: string; order: number }[] {
  const sorted = sortItems(items)
  const i = sorted.findIndex((x) => x.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= sorted.length || sorted[j].done !== sorted[i].done) return []
  ;[sorted[i], sorted[j]] = [sorted[j], sorted[i]]
  // Re-number everything so duplicate orders (e.g. from two devices) get untangled too.
  const changes: { id: string; order: number }[] = []
  sorted.forEach((x, k) => {
    if (x.order !== k) changes.push({ id: x.id, order: k })
  })
  return changes
}

export function nextOrder(items: Pick<ChecklistItem, 'order'>[]): number {
  return items.reduce((m, x) => Math.max(m, x.order + 1), 0)
}
