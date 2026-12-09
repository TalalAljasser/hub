import { addDays, differenceInCalendarDays, getDay } from 'date-fns'
import { formatNumber, msg, t, tn } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'

/**
 * The Islamic (Hijri) calendar from the device's Umm al-Qura calendar (Intl), so it works
 * offline. Real dates follow moon sighting, which can move them by a day where you live.
 */

export interface HijriParts {
  year: number
  /** 1-12 */
  month: number
  /** 1-30 */
  day: number
}

/** English, marked with msg(): show with t(). */
export const HIJRI_MONTHS = [
  msg('Muharram'),
  msg('Safar'),
  msg('Rabi al-Awwal'),
  msg('Rabi al-Thani'),
  msg('Jumada al-Ula'),
  msg('Jumada al-Akhirah'),
  msg('Rajab'),
  msg('Shaban'),
  msg('Ramadan'),
  msg('Shawwal'),
  msg('Dhul Qadah'),
  msg('Dhul Hijjah'),
]

const partsFmt = (() => {
  try {
    return new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { year: 'numeric', month: 'numeric', day: 'numeric' })
  } catch {
    return null
  }
})()

/** The Hijri date of a day (worked out at noon, away from daylight-saving edges); null if the device can't. */
export function hijriOf(d: Date): HijriParts | null {
  if (!partsFmt) return null
  try {
    const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)
    const parts = partsFmt.formatToParts(noon)
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
    const out = { year: get('year'), month: get('month'), day: get('day') }
    return Number.isFinite(out.year) && out.month >= 1 && out.month <= 12 && out.day >= 1 ? out : null
  } catch {
    return null
  }
}

/** "29 Jumada al-Akhirah 1448" (in Arabic: 29 جمادى الآخرة 1448) */
export function hijriLabel(h: HijriParts, withYear = true): string {
  return `${formatNumber(h.day)} ${t(HIJRI_MONTHS[h.month - 1])}${withYear ? ` ${formatNumber(h.year, { useGrouping: false })}` : ''}`
}

export type IslamicDayId = 'new-year' | 'ashura' | 'ramadan' | 'eid-fitr' | 'dhul-hijjah' | 'arafah' | 'eid-adha'

export interface IslamicDay {
  id: IslamicDayId
  month: number
  day: number
  /** English, marked with msg(): show with t() */
  name: string
  /** A line about it (English, marked with msg()) */
  note: string
  /** Runs until this Hijri day of the same month (the first ten days), or the month's end (Ramadan) */
  untilDay?: number | 'end'
}

export const ISLAMIC_DAYS: IslamicDay[] = [
  { id: 'new-year', month: 1, day: 1, name: msg('Islamic New Year'), note: msg('The first of Muharram.') },
  { id: 'ashura', month: 1, day: 10, name: msg('Ashura'), note: msg('A sunnah fast, with the day before (or after) it.') },
  { id: 'ramadan', month: 9, day: 1, name: msg('Ramadan'), note: msg('The month of fasting.'), untilDay: 'end' },
  { id: 'eid-fitr', month: 10, day: 1, name: msg('Eid al-Fitr'), note: msg('No fasting on Eid. Zakat al-Fitr is due before the prayer.') },
  { id: 'dhul-hijjah', month: 12, day: 1, name: msg('First ten days of Dhul Hijjah'), note: msg('The best days of the year for good deeds.'), untilDay: 10 },
  { id: 'arafah', month: 12, day: 9, name: msg('Day of Arafah'), note: msg('A sunnah fast for those not on Hajj.') },
  { id: 'eid-adha', month: 12, day: 10, name: msg('Eid al-Adha'), note: msg('No fasting on Eid and the three days after it.') },
]

export interface IslamicDate {
  id: IslamicDayId
  /** English, marked with msg(): show with t() */
  name: string
  note: string
  /** First day, yyyy-MM-dd */
  date: string
  /** Last day for ones that run over several days */
  end?: string
  hijri: HijriParts
}

/** Hijri dates for a run of days starting at `from`, one per day. */
function scan(from: Date, days: number): { key: string; h: HijriParts }[] {
  const out: { key: string; h: HijriParts }[] = []
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i)
    const h = hijriOf(d)
    if (h) out.push({ key: toKey(d), h })
  }
  return out
}

/**
 * The special days from `from` on (looking `days` ahead), soonest first. One that has
 * already started but not finished (e.g. we're in Ramadan) is included.
 */
export function upcomingIslamicDates(from: Date, days = 400): IslamicDate[] {
  const today = toKey(from)
  const run = scan(addDays(from, -31), days + 31 + 31)
  const out: IslamicDate[] = []
  run.forEach(({ key, h }, i) => {
    const def = ISLAMIC_DAYS.find((x) => x.month === h.month && x.day === h.day)
    if (!def) return
    let end: string | undefined
    if (def.untilDay) {
      for (let j = i + 1; j < run.length && run[j].h.month === h.month; j++) {
        end = run[j].key
        if (def.untilDay !== 'end' && run[j].h.day >= def.untilDay) break
      }
    }
    if ((end ?? key) < today) return
    if (key > toKey(addDays(from, days))) return
    out.push({ id: def.id, name: def.name, note: def.note, date: key, ...(end ? { end } : {}), hijri: h })
  })
  return out
}

/** Days you shouldn't fast: the two Eids and the days of Tashreeq (11–13 Dhul Hijjah). */
export function isForbiddenFast(h: HijriParts): boolean {
  return (h.month === 10 && h.day === 1) || (h.month === 12 && h.day >= 10 && h.day <= 13)
}

export type SunnahFastKind = 'monday' | 'thursday' | 'white' | 'arafah' | 'tasua' | 'ashura'

export interface SunnahFast {
  date: string
  kinds: SunnahFastKind[]
  /** "Monday · White day (13 Rajab)", in the app's language */
  label: string
  hijri: HijriParts
}

const KIND_LABELS: Record<SunnahFastKind, string> = {
  monday: msg('Monday'),
  thursday: msg('Thursday'),
  white: msg('White day'),
  arafah: msg('Day of Arafah'),
  tasua: msg('Tasu’a (9 Muharram)'),
  ashura: msg('Ashura'),
}

/** Which sunnah fasts fall on a day (none in Ramadan or on days you shouldn't fast). */
export function sunnahFastKinds(d: Date, h: HijriParts): SunnahFastKind[] {
  if (h.month === 9 || isForbiddenFast(h)) return []
  const kinds: SunnahFastKind[] = []
  if (h.month === 12 && h.day === 9) kinds.push('arafah')
  if (h.month === 1 && h.day === 9) kinds.push('tasua')
  if (h.month === 1 && h.day === 10) kinds.push('ashura')
  const wd = getDay(d)
  if (wd === 1) kinds.push('monday')
  if (wd === 4) kinds.push('thursday')
  if (h.day >= 13 && h.day <= 15) kinds.push('white')
  return kinds
}

export function sunnahFastLabel(kinds: SunnahFastKind[], h: HijriParts): string {
  return kinds.map((k) => (k === 'white' ? t('White day ({date})', { date: hijriLabel(h, false) }) : t(KIND_LABELS[k]))).join(' · ')
}

/** Sunnah fast days from `from` for `days` days. */
export function sunnahFasts(from: Date, days = 14): SunnahFast[] {
  return scan(from, days).flatMap(({ key, h }) => {
    const kinds = sunnahFastKinds(fromKey(key), h)
    return kinds.length ? [{ date: key, kinds, label: sunnahFastLabel(kinds, h), hijri: h }] : []
  })
}

/**
 * The next time (today or later) a date comes round again in the Hijri calendar, e.g. a
 * zakat year. A 30th falls on the 29th in a month that has only 29 days. Null if the
 * device has no Hijri calendar or the date isn't valid.
 */
export function nextHijriAnniversary(dateKey: string, today: Date, maxDays = 400): string | null {
  const start = fromKey(dateKey)
  if (Number.isNaN(start.getTime())) return null
  const target = hijriOf(start)
  if (!target) return null
  const run = scan(today, maxDays + 1)
  for (let i = 0; i < run.length; i++) {
    const { key, h } = run[i]
    if (h.month !== target.month) continue
    if (h.day === target.day) return key
    const next = run[i + 1]
    if (target.day > h.day && next && next.h.month !== h.month) return key
  }
  return null
}

/** "today", "tomorrow", "in 12 days" */
export function countdownDays(date: string, now: Date): string {
  const n = differenceInCalendarDays(fromKey(date), now)
  if (n <= 0) return t('today')
  if (n === 1) return t('tomorrow')
  return tn(n, 'in {n} day', 'in {n} days')
}
