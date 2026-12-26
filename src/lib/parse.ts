import * as chrono from 'chrono-node/en'
import { addDays, differenceInCalendarDays } from 'date-fns'
import { LOCALE } from '../i18n'
import { firstOccurrenceFrom, fromKey, isWeekday, nextOccurrence, timeToMinutes, toKey } from './dates'
import type { Priority, Repeat } from '../types'
import { normalizeDigits } from './digits'

export interface ParsedTask {
  title: string
  due?: string
  dueTime?: string
  priority: Priority
  repeat?: Repeat
  /** Name after a #, e.g. "#school" -> "school" */
  listName?: string
  /** An early reminder, minutes before it's due: "remind 2d" -> 2880 */
  remindBefore?: number
  /** "~easy" -> 'low', "~hard" -> 'high' */
  energy?: 'low' | 'high'
}

const UNIT_MINUTES: Record<string, number> = { m: 1, h: 60, d: 1440, w: 10080 }

/**
 * The typed text twice, always cut alike: `read` has Arabic digits as 0-9, for matching;
 * `kept` is as typed, for the title and list name. (normalizeDigits keeps the length.)
 */
interface Typed {
  read: string
  kept: string
}

const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'
/** "dec 28 10 to 11": the 10 is an hour, though the date parser takes it for the year 2010. */
const BARE_HOUR = new RegExp(`(?<![\\p{L}\\d/.])(?:${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}),?\\s+(?=(?:1\\d|2[0-3])(?![\\w/.:]))`, 'iu')

/** Holds the place of the "at " added to `read`; squash drops it if the date phrase didn't take it. */
const ADDED = '\ue000'

function typed(input: string): Typed {
  const x = { read: ` ${normalizeDigits(input)} `, kept: ` ${input} ` }
  const m = BARE_HOUR.exec(x.read)
  if (!m) return x
  const at = m.index + m[0].length
  // "dec 28 12 midnight": the word says it by itself.
  const twelve = /^12\s+(?=(?:noon|midnight)\b)/i.exec(x.read.slice(at))
  if (twelve) return cut(x, at, twelve[0].length)
  const gap = ADDED.repeat(3)
  // "dec 28 15 min": a length, only kept from being read as the year.
  const length = /^\d+[\s-]*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|wks?|months?|years?|yrs?|h|m|d|w)(?![a-z])/i.test(x.read.slice(at))
  const put = (s: string, text: string) => s.slice(0, at) + text + s.slice(at)
  return { read: put(x.read, length ? gap : 'at '), kept: put(x.kept, gap) }
}

/** Both copies with `length` characters at `index` replaced by `put`. */
function cut(x: Typed, index: number, length: number, put = ''): Typed {
  const at = (s: string) => s.slice(0, index) + put + s.slice(index + length)
  return { read: at(x.read), kept: at(x.kept) }
}

/** Cuts the first match of `re`, except the space before it (its first group). */
function take(x: Typed, re: RegExp): { x: Typed; m?: RegExpExecArray } {
  const m = re.exec(x.read)
  return m ? { x: cut(x, m.index + m[1].length, m[0].length - m[1].length), m } : { x }
}

/** "remind 2d", "remind 1 hour", "remind me 1 week before": minutes, up to 60 days. */
function takeRemind(x: Typed): { x: Typed; minutes?: number } {
  const out = take(x, /(\s)remind(?:\s+me)?\s+(\d{1,3})\s*(m|mins?|minutes?|h|hrs?|hours?|d|days?|w|wks?|weeks?)(?:\s+(?:before|early))?(?=\s)/i)
  const value = out.m ? Number(out.m[2]) * UNIT_MINUTES[out.m[3][0].toLowerCase()] : 0
  return value > 0 ? { x: out.x, minutes: Math.min(value, 60 * 1440) } : { x }
}

const WEEKDAY = '(mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur|sun)(day)?'

/** The day itself if it's Monday to Friday, else the next Monday. */
function onWeekday(key: string): string {
  return isWeekday(fromKey(key)) ? key : nextOccurrence(key, 'weekdays')
}

function squash(s: string): string {
  return s.replaceAll(ADDED, '').replace(/\s+/g, ' ').trim()
}

/** Remove the date phrase chrono found, plus a dangling "on/at/by/due" (or a range's "from") before it. */
function cutDatePhrase(x: Typed, found: FoundDate): Typed {
  const lead = (found.range ? /\b(on|at|by|due|for|this|from)\s*$/i : /\b(on|at|by|due|for|this)\s*$/i).exec(x.read.slice(0, found.index))
  const from = lead ? lead.index : found.index
  return cut(x, from, found.index + found.text.length - from, ' ')
}

interface FoundDate {
  /** Where the phrase is in the text */
  index: number
  text: string
  /** yyyy-MM-dd */
  day: string
  /** A day was named (not just a time) */
  hasDay: boolean
  /** A month or year was named ("next month", "in may") */
  named?: boolean
  /** Two ends were typed ("9 to 11", "dec 28-30") */
  range?: boolean
  /** The last day, yyyy-MM-dd, when a later day was typed ("dec 28 - jan 3") */
  endDay?: string
  /** HH:mm */
  start?: string
  end?: string
}

const DAY = 1440
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes()
const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

/** A length and nothing else ("30 minutes", "for 2 hours", "5 days a week"): a time says "in 2 h" or "2 hours later". */
const LENGTH =
  /^(?:for\s+)?(?:(?:about|around)\s+)?(?:(?:\d+(?:\.\d+)?|an?(?:\s+few)?|the|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half(?:\s+an?)?|few|several|(?:a\s+)?couple(?:\s+of)?)\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|wks?|months?|years?|yrs?|h|m|d|w)(?![a-z])(?:\s*,)?(?:\s*and\b)?\s*)+(?:(?:a|per)\s+(?:day|week|month|year))?$/

/** Words that alone say what kind of thing it is ("Morning workout", "night cream"), not when. */
const LONE = /^(?:(?:last\s+)?(?:morning|afternoon|evening|night|weekend)|now)$/

/** What makes "3/4" a date and not a fraction, when no year, weekday or time says so. */
const DATE_LEAD = /(?:\b(?:on|by|due|before|until|till)|(?:^|\s)(?:يوم|بتاريخ|تاريخ|قبل|حتى|الأحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|السبت))\s+$/i

/** "28/12" or "12/28": with a part over 12 it's a day and a month, unless it's "24/7" or a size ("5/16 inch"). */
const isDayMonth = (typed: string, after: string) =>
  !/^\s*-?(?:inch(?:es)?\b|["”″])/i.test(after) && [...typed.matchAll(/(\d{1,2})\/(\d{1,2})/g)].some(([pair, a, b]) => pair !== '24/7' && Math.max(+a, +b) > 12)

/** Words the date parser takes for a date that aren't one: "a second chair", "2 m of cable", "we sat down", "1/2 kg". */
function isRealDate(r: chrono.ParsedResult, text: string, now: Date): boolean {
  const phrase = r.text.trim().toLowerCase()
  const before = text.slice(0, r.index)
  const after = text.slice(r.index + r.text.length)
  const sure = (part: 'year' | 'month' | 'day' | 'weekday' | 'hour') => r.start.isCertain(part)
  if (/^(an?\s+)?second$/.test(phrase) || /^[\d.]+\s*[a-z]$/.test(phrase) || LENGTH.test(phrase) || LONE.test(phrase)) return false
  // As typed: `r` may have read the swapped text.
  const typed = text.slice(r.index, r.index + r.text.length)
  if (/\d\/\d/.test(phrase) && !isDayMonth(typed, after) && !sure('year') && !sure('weekday') && !sure('hour') && !DATE_LEAD.test(before) && !(r.end && /\bfrom\s+$/i.test(before))) return false
  if (phrase === 'sat') return !/\b(i|we|he|she|they|you|it|who|just|never|had)\s+$/i.test(before) && !/^\s*(down|beside|behind|there|through)\b/i.test(after)
  if (phrase === 'sun') return !/\b(the|some|more|of)\s+$/i.test(before) && !/^\s*-?(room|cream|screen|block|hat|glasses|light|bed|lounger|lamp|shade|dress|protection)\b/i.test(after)
  if (!sure('day') && !sure('weekday')) {
    // "this month" or "this year" began in the past: it's no date to put something on.
    if ((sure('month') || sure('year')) && toKey(r.start.date()) < toKey(now)) return false
    // A month by itself ("the march budget") only counts after "in", "by"…
    if (/^[a-z]+$/.test(phrase) && sure('month')) return /\b(in|by|due|this|next|for|until|till|before|from|early|late)\s+$/i.test(before)
  }
  return true
}

/** Whether this device writes 3/4 as the 3rd of April. */
const DAY_FIRST = (() => {
  const parts = new Intl.DateTimeFormat(LOCALE).formatToParts(new Date(2000, 11, 31)).map((p) => p.type)
  return parts.indexOf('day') < parts.indexOf('month')
})()

/**
 * The date parser reads month first, so day-first numbers are swapped before it sees them
 * (same length). chrono's own British setting also stops reading "dec 28".
 */
function monthFirst(text: string): string {
  return text.replace(/(?<![\d/.])(\d{1,2})([/.-])(\d{1,2})(\2\d{2,4})?(?![\d/])/g, (m, d: string, sep: string, mo: string, year?: string) =>
    year || sep === '/' ? `${mo}${sep}${d}${year ?? ''}` : m,
  )
}

/**
 * The first real date or time in the text; `skip` is a stretch to leave alone. Where am or
 * pm wasn't typed, a range takes the nearest sensible reading: "12 to 1" is an hour at
 * lunch and "11-1pm" starts in the morning, but "10pm-2" runs past midnight.
 */
function findDate(text: string, now: Date, skip?: [number, number]): FoundDate | null {
  const r = chrono
    .parse(DAY_FIRST ? monthFirst(text) : text, now, { forwardDate: true })
    .find((x) => isRealDate(x, text, now) && !(skip && x.index < skip[1] && x.index + x.text.length > skip[0]))
  if (!r) return null
  let day = toKey(r.start.date())
  // A later day counts as typed. A time range that only runs past midnight ("9pm to 1") doesn't.
  let endDay: string | undefined
  if (r.end && (r.end.isCertain('day') || r.end.isCertain('weekday'))) {
    const days = differenceInCalendarDays(r.end.date(), r.start.date())
    const bothTimed = r.start.isCertain('hour') && r.end.isCertain('hour')
    if (days > 0 && (days > 1 || !bothTimed || minutesOf(r.end.date()) > minutesOf(r.start.date()))) endDay = toKey(r.end.date())
  }
  const hasDay = !!endDay || r.start.isCertain('day') || r.start.isCertain('weekday') || /\b(today|tonight|tomorrow)\b/i.test(r.text)
  const named = r.start.isCertain('month') || r.start.isCertain('year')
  let { index, text: phrase } = r
  if (/^[a-z]+\s*$/i.test(phrase) && !hasDay && r.start.isCertain('month')) {
    // "in may": the "in" goes with it
    const lead = /\bin\s+$/i.exec(text.slice(0, index))?.[0] ?? ''
    index -= lead.length
    phrase = lead + phrase
  }
  const found = { index, text: phrase, hasDay, named, range: !!r.end, endDay }
  if (!r.start.isCertain('hour')) return { ...found, day }
  let start = minutesOf(r.start.date())
  if (!r.end?.isCertain('hour')) return { ...found, day, start: clock(start) }
  let end = minutesOf(r.end.date())
  const half = DAY / 2
  if (end <= start && !endDay) {
    const startTyped = r.start.isCertain('meridiem')
    const endTyped = r.end.isCertain('meridiem')
    if (!endTyped && end < half && end + half > start) end += half
    else if (endTyped && !startTyped && start >= half && start - half < end) {
      start -= half
      if (!hasDay && day === toKey(now) && start < minutesOf(now)) day = toKey(addDays(fromKey(day), 1))
    } else if (endTyped && !startTyped && start < half && end < half) start += half
  }
  return { ...found, day, start: clock(start), end: clock(end) }
}

/**
 * Natural-language quick add:
 *   "call dentist friday 3pm !high #personal"
 *   "gym every weekday 6am"
 *   "send the report by dec 12 #work p1"
 *   "report due fri 5pm remind 2d ~hard" (an early reminder and how much energy it takes)
 */
export function parseTask(input: string, now: Date = new Date()): ParsedTask {
  // Digits typed on an Arabic keyboard (٥) read like 5.
  let x = typed(input)
  let priority: Priority = 0
  let repeat: Repeat | undefined
  let listName: string | undefined
  let energy: 'low' | 'high' | undefined

  // remind 2d (before the date parser, so "2 days" isn't read as a date)
  const remind = takeRemind(x)
  x = remind.x

  // ~easy / ~hard
  const effort = take(x, /(\s)~(easy|low|hard|high)(?=\s)/i)
  if (effort.m) energy = /easy|low/i.test(effort.m[2]) ? 'low' : 'high'
  x = effort.x

  // #list (\p{M}: Arabic marks like shadda are part of the word)
  const list = take(x, /(\s)#([\p{L}\p{M}\p{N}_-]+)/u)
  if (list.m) listName = x.kept.slice(list.m.index + 2, list.m.index + list.m[0].length)
  x = list.x

  // Priority: !, !!, !!!, !low/!med/!high, p1/p2/p3
  const mark = take(x, /(\s)(!{1,3}|!high|!medium|!med|!low|p[123])(?=\s)/i)
  if (mark.m) {
    const t = mark.m[2].toLowerCase()
    if (t === '!!!' || t === '!high' || t === 'p1') priority = 3
    else if (t === '!!' || t === '!med' || t === '!medium' || t === 'p2') priority = 2
    else priority = 1
  }
  x = mark.x

  const rep = takeRepeat(x)
  x = rep.x
  repeat = rep.repeat

  let due: string | undefined
  let dueTime: string | undefined
  const found = findDate(x.read, now, rep.skip)
  if (found) {
    due = found.day
    dueTime = found.start
    // A task has one date: a range of days stays in the title, so its end isn't lost.
    if (!found.endDay) x = cutDatePhrase(x, found)
  }

  if (repeat && !due) due = firstOccurrenceFrom(now, repeat)
  // "gym every weekday 6am" typed on a Saturday: the time is tomorrow (Sunday), but the first gym day is Monday.
  if (repeat === 'weekdays' && due) due = onWeekday(due)

  const title = squash(x.kept) || squash(input)
  return { title, due, dueTime, priority, repeat, listName, remindBefore: remind.minutes, energy }
}

export interface ParsedEvent {
  title: string
  date: string
  start?: string
  end?: string
  /** The last day when it's a later one ("dec 28-30", or "dinner 7pm-1am" past midnight); `end` is on that day. */
  endDate?: string
  repeat?: Repeat
  /** "daily dec 28-30": the last day it repeats on. */
  repeatUntil?: string
  /** false when the text had no date in it (date then defaults to today) */
  hasDate: boolean
}

/**
 * Natural-language event:
 *   "lunch with Sara tomorrow 1pm"
 *   "Physics lecture every monday 10-11:30am"
 */
export function parseEvent(input: string, now: Date = new Date()): ParsedEvent {
  const rep = takeRepeat(typed(input))
  let x = rep.x
  const repeat = rep.repeat

  let date = toKey(now)
  let hasDate = false
  let start: string | undefined
  let end: string | undefined
  const found = findDate(x.read, now, rep.skip)
  if (found) {
    date = found.day
    hasDate = found.hasDay || !!found.named
    if (found.start) {
      start = found.start
      // A start alone lasts an hour, past midnight if need be ("fri 11:59pm").
      end = found.end ?? clock((timeToMinutes(start) + 60) % DAY)
    }
    x = cutDatePhrase(x, found)
  }
  if (repeat) {
    hasDate = true
    if (!found) date = firstOccurrenceFrom(now, repeat)
    if (repeat === 'weekdays') date = onWeekday(date)
  }
  let endDate = found?.endDay && found.endDay > date ? found.endDay : undefined
  let repeatUntil: string | undefined
  // A range as long as the gap between repeats ("daily dec 28-30") says when they stop, not how long each lasts.
  if (repeat && endDate && differenceInCalendarDays(fromKey(endDate), fromKey(date)) >= REPEAT_GAP[repeat]) {
    repeatUntil = endDate
    endDate = undefined
  }
  // "dinner 7pm-1am": it ends the next day.
  if (!endDate && start && end && end <= start) endDate = toKey(addDays(fromKey(date), 1))
  return { title: squash(x.kept) || squash(input), date, start, end, endDate, repeat, repeatUntil, hasDate }
}

/** Days between one repeat and the next, at least. */
const REPEAT_GAP: Record<Repeat, number> = { daily: 1, weekdays: 1, weekly: 7, monthly: 28, yearly: 365 }

/** A parsed event's own fields, moved to `fallback` (the chosen day) when the text named no day. */
export function eventFields({ hasDate, ...p }: ParsedEvent, fallback?: string): Omit<ParsedEvent, 'hasDate'> {
  if (!hasDate && fallback) {
    p.date = fallback
    // Without a day of its own, only "7pm-1am" has an end day: the one after.
    if (p.endDate) p.endDate = toKey(addDays(fromKey(fallback), 1))
  }
  for (const k of ['start', 'end', 'endDate', 'repeat', 'repeatUntil'] as const) if (!p[k]) delete p[k]
  return p
}

const NTH = '(?:first|second|third|fourth|fifth|last|[1-5](?:st|nd|rd|th))'
const UNSUPPORTED = new RegExp(
  [
    // "every last friday of the month", "first friday of every month"
    `\\b(?:every\\s+)?${NTH}\\s+${WEEKDAY}\\s+(?:of|in)\\s+(?:the|every|each|next|this)\\s+month\\b`,
    `\\bevery\\s+(?:first|fourth|fifth|last)\\s+${WEEKDAY}\\b`,
    // "every month on the 1st", "on the 1st of every month"
    `\\b(?:every\\s+month|monthly)\\s+on\\s+(?:the\\s+(?:\\d{1,2}(?:st|nd|rd|th)?|${NTH})(?:\\s+${WEEKDAY})?|\\d{1,2}(?:st|nd|rd|th))\\b`,
    `\\b(?:on\\s+)?the\\s+(?:\\d{1,2}(?:st|nd|rd|th)|first|last)(?:\\s+day)?\\s+(?:of\\s+)?(?:every|each)\\s+month\\b`,
    `\\b(?:bi|semi|tri)[-\\s]?(?:daily|weekly|monthly|yearly|annual(?:ly)?)\\b`,
    `\\b(?:twice|thrice|(?:\\d+|two|three|four|five|six)\\s*(?:times|x))(?:\\s+(?:a|per|every|each))?\\s+(?:daily|weekly|monthly|yearly|day|week|month|year)\\b`,
    `\\bevery\\s+${WEEKDAY}\\s*(?:to|-|–|through|thru|till|until)\\s*${WEEKDAY}\\b`,
    `\\bevery\\s+(?:(?:other|second|third|\\d+(?:st|nd|rd|th)?|two|three|four|five|six)\\s+[a-z]+|${WEEKDAY}(?:\\s*(?:,|and|&|/|\\+)\\s*(?:and\\s+)?${WEEKDAY})+)\\b`,
  ].join('|'),
  'i',
)

/**
 * Repeat words, shared by tasks and events: "every monday" (keeps "monday" so the date
 * parser picks the day), "every weekday", "daily", "every week"/"weekly", "monthly", "yearly".
 * Repeats the app doesn't have ("every 2 weeks", "bi-weekly", "first friday of every month")
 * stay in the text: `skip` is where, so they aren't read as a single date either.
 */
function takeRepeat(x: Typed): { x: Typed; repeat?: Repeat; skip?: [number, number] } {
  const other = UNSUPPORTED.exec(x.read)
  if (other) return { x, skip: [other.index, other.index + other[0].length] }
  const day = new RegExp(`\\bevery\\s+(${WEEKDAY})\\b`, 'i').exec(x.read)
  if (day) return { x: cut(x, day.index, day[0].length - day[1].length), repeat: 'weekly' }
  const rules: [RegExp, Repeat][] = [
    [/\bevery\s*weekdays?\b|\bweekdays\b/i, 'weekdays'],
    [/\bevery\s*day\b|\bdaily\b/i, 'daily'],
    [/\bevery\s*week\b|\bweekly\b/i, 'weekly'],
    [/\bevery\s*month\b|\bmonthly\b/i, 'monthly'],
    [/\bevery\s*year\b|\byearly\b|\bannually\b/i, 'yearly'],
  ]
  for (const [re, repeat] of rules) {
    const m = re.exec(x.read)
    if (m) return { x: cut(x, m.index, m[0].length, ' '), repeat }
  }
  return { x }
}

/** "#tags" inside an idea's text */
export function extractTags(text: string): string[] {
  const tags = new Set<string>()
  for (const m of text.matchAll(/(^|\s)#([\p{L}\p{M}\p{N}_-]+)/gu)) tags.add(m[2].toLowerCase())
  return [...tags]
}
