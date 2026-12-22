import * as chrono from 'chrono-node/en'
import { addDays } from 'date-fns'
import { addMinutesToTime, firstOccurrenceFrom, fromKey, isWeekday, nextOccurrence, toKey } from './dates'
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

/** "remind 2d", "remind 1 hour", "remind me 1 week before": minutes, up to 60 days. */
function takeRemind(text: string): { text: string; minutes?: number } {
  let minutes: number | undefined
  const out = text.replace(
    /(\s)remind(?:\s+me)?\s+(\d{1,3})\s*(m|mins?|minutes?|h|hrs?|hours?|d|days?|w|wks?|weeks?)(?:\s+(?:before|early))?(?=\s)/i,
    (_m, sp: string, n: string, unit: string) => {
      const value = Number(n) * UNIT_MINUTES[unit[0].toLowerCase()]
      if (value > 0) minutes = Math.min(value, 60 * 1440)
      return sp
    },
  )
  return minutes ? { text: out, minutes } : { text }
}

const WEEKDAY = '(mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur|sun)(day)?'

/** The day itself if it's Monday to Friday, else the next Monday. */
function onWeekday(key: string): string {
  return isWeekday(fromKey(key)) ? key : nextOccurrence(key, 'weekdays')
}

function squash(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

/** Remove the date phrase chrono found, plus a dangling "on/at/by/due" before it. */
function cutDatePhrase(text: string, index: number, phrase: string): string {
  const before = text.slice(0, index).replace(/\b(on|at|by|due|for|this)\s*$/i, '')
  const after = text.slice(index + phrase.length)
  return squash(`${before} ${after}`)
}

interface FoundDate {
  /** Where the phrase is in the text */
  index: number
  text: string
  /** yyyy-MM-dd */
  day: string
  /** A day was named (not just a time) */
  hasDay: boolean
  /** HH:mm */
  start?: string
  end?: string
}

const DAY = 1440
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes()
const clock = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

/** Words the date parser takes for a date that aren't one: "a second chair", "2 m of cable", "we sat down". */
function isRealDate(r: chrono.ParsedResult, text: string): boolean {
  const phrase = r.text.trim().toLowerCase()
  const before = text.slice(0, r.index)
  const after = text.slice(r.index + r.text.length)
  // Lengths and amounts: a real one says "in 2 h", which chrono includes.
  if (/^(an?\s+)?second$/.test(phrase) || /^[\d.]+\s*[a-z]$/.test(phrase)) return false
  if (phrase === 'sat') return !/\b(i|we|he|she|they|you|it|who|just|never|had)\s+$/i.test(before) && !/^\s*(down|beside|behind|there|through)\b/i.test(after)
  if (phrase === 'sun') return !/\b(the|some|more|of)\s+$/i.test(before) && !/^\s*-?(room|cream|screen|block|hat|glasses|light|bed|lounger|lamp|shade|dress|protection)\b/i.test(after)
  // A month by itself ("the march budget") only counts after "in", "by"…
  if (/^[a-z]+$/.test(phrase) && r.start.isCertain('month') && !r.start.isCertain('day') && !r.start.isCertain('weekday'))
    return /\b(in|by|due|this|next|for|until|till|before|from|early|late)\s+$/i.test(before)
  return true
}

/**
 * The first real date or time in the text; `skip` is a stretch to leave alone. Where am or
 * pm wasn't typed, a range takes the nearest sensible reading: "12 to 1" is an hour at
 * lunch and "11-1pm" starts in the morning, but "10pm-2" runs past midnight.
 */
function findDate(text: string, now: Date, skip?: [number, number]): FoundDate | null {
  const r = chrono
    .parse(text, now, { forwardDate: true })
    .find((x) => isRealDate(x, text) && !(skip && x.index < skip[1] && x.index + x.text.length > skip[0]))
  if (!r) return null
  let day = toKey(r.start.date())
  const hasDay = r.start.isCertain('day') || r.start.isCertain('weekday') || /\b(today|tonight|tomorrow)\b/i.test(r.text)
  let { index, text: phrase } = r
  if (/^[a-z]+\s*$/i.test(phrase) && !hasDay && r.start.isCertain('month')) {
    // "in may": the "in" goes with it
    const lead = /\bin\s+$/i.exec(text.slice(0, index))?.[0] ?? ''
    index -= lead.length
    phrase = lead + phrase
  }
  if (!r.start.isCertain('hour')) return { index, text: phrase, day, hasDay }
  let start = minutesOf(r.start.date())
  if (!r.end?.isCertain('hour')) return { index, text: phrase, day, hasDay, start: clock(start) }
  let end = minutesOf(r.end.date())
  const half = DAY / 2
  if (end <= start) {
    const startTyped = r.start.isCertain('meridiem')
    const endTyped = r.end.isCertain('meridiem')
    if (!endTyped && end < half && end + half > start) end += half
    else if (endTyped && !startTyped && start >= half && start - half < end) {
      start -= half
      if (!hasDay && day === toKey(now) && start < minutesOf(now)) day = toKey(addDays(fromKey(day), 1))
    } else if (endTyped && !startTyped && start < half && end < half) start += half
  }
  return { index, text: phrase, day, hasDay, start: clock(start), end: clock(end) }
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
  let text = ` ${normalizeDigits(input)} `
  let priority: Priority = 0
  let repeat: Repeat | undefined
  let listName: string | undefined
  let energy: 'low' | 'high' | undefined

  // remind 2d (before the date parser, so "2 days" isn't read as a date)
  const remind = takeRemind(text)
  text = remind.text

  // ~easy / ~hard
  text = text.replace(/(\s)~(easy|low|hard|high)(?=\s)/i, (_m, sp: string, word: string) => {
    energy = /easy|low/i.test(word) ? 'low' : 'high'
    return sp
  })

  // #list
  text = text.replace(/(\s)#([\p{L}\p{N}_-]+)/u, (_m, sp: string, name: string) => {
    listName = name
    return sp
  })

  // Priority: !, !!, !!!, !low/!med/!high, p1/p2/p3
  text = text.replace(/(\s)(!{1,3}|!high|!medium|!med|!low|p[123])(?=\s)/i, (_m, sp: string, tok: string) => {
    const t = tok.toLowerCase()
    if (t === '!!!' || t === '!high' || t === 'p1') priority = 3
    else if (t === '!!' || t === '!med' || t === '!medium' || t === 'p2') priority = 2
    else priority = 1
    return sp
  })

  const rep = takeRepeat(text)
  text = rep.text
  repeat = rep.repeat

  let due: string | undefined
  let dueTime: string | undefined
  const found = findDate(text, now, rep.skip)
  if (found) {
    due = found.day
    dueTime = found.start
    text = cutDatePhrase(text, found.index, found.text)
  }

  if (repeat && !due) due = firstOccurrenceFrom(now, repeat)
  // "gym every weekday 6am" typed on a Saturday: the time is tomorrow (Sunday), but the first gym day is Monday.
  if (repeat === 'weekdays' && due) due = onWeekday(due)

  const title = squash(text) || squash(input)
  return { title, due, dueTime, priority, repeat, listName, remindBefore: remind.minutes, energy }
}

export interface ParsedEvent {
  title: string
  date: string
  start?: string
  end?: string
  /** The day after `date` when it runs past midnight ("dinner 7pm-1am"); `end` is on that day. */
  endDate?: string
  repeat?: Repeat
  /** false when the text had no date in it (date then defaults to today) */
  hasDate: boolean
}

/**
 * Natural-language event:
 *   "lunch with Sara tomorrow 1pm"
 *   "Physics lecture every monday 10-11:30am"
 */
export function parseEvent(input: string, now: Date = new Date()): ParsedEvent {
  let text = ` ${normalizeDigits(input)} `
  let repeat: Repeat | undefined
  const rep = takeRepeat(text)
  text = rep.text
  repeat = rep.repeat

  let date = toKey(now)
  let hasDate = false
  let start: string | undefined
  let end: string | undefined
  let overnight = false
  const found = findDate(text, now, rep.skip)
  if (found) {
    date = found.day
    hasDate = found.hasDay
    if (found.start) {
      start = found.start
      end = found.end ?? addMinutesToTime(start, 60)
      // "dinner 7pm-1am": it ends the next day.
      overnight = end <= start
    }
    text = cutDatePhrase(text, found.index, found.text)
  }
  if (repeat) {
    hasDate = true
    if (!found) date = firstOccurrenceFrom(now, repeat)
    if (repeat === 'weekdays') date = onWeekday(date)
  }
  const endDate = overnight ? toKey(addDays(fromKey(date), 1)) : undefined
  return { title: squash(text) || squash(input), date, start, end, endDate, repeat, hasDate }
}

const UNSUPPORTED = new RegExp(
  `\\bevery\\s+(?:(?:other|second|third|\\d+(?:st|nd|rd|th)?|two|three|four|five|six)\\s+[a-z]+|${WEEKDAY}(?:\\s*(?:,|and|&|/|\\+)\\s*(?:and\\s+)?${WEEKDAY})+)\\b`,
  'i',
)

/**
 * Repeat words, shared by tasks and events: "every monday" (keeps "monday" so the date
 * parser picks the day), "every weekday", "daily", "every week"/"weekly", "monthly", "yearly".
 * Repeats the app doesn't have ("every 2 weeks", "every mon and wed") stay in the text:
 * `skip` is where, so they aren't read as a single date either.
 */
function takeRepeat(input: string): { text: string; repeat?: Repeat; skip?: [number, number] } {
  const other = UNSUPPORTED.exec(input)
  if (other) return { text: input, skip: [other.index, other.index + other[0].length] }
  const everyDay = new RegExp(`\\bevery\\s+(${WEEKDAY})\\b`, 'i')
  if (everyDay.test(input)) return { text: input.replace(everyDay, (_m, day: string) => day), repeat: 'weekly' }
  const rules: [RegExp, Repeat][] = [
    [/\bevery\s*weekdays?\b|\bweekdays\b/i, 'weekdays'],
    [/\bevery\s*day\b|\bdaily\b/i, 'daily'],
    [/\bevery\s*week\b|\bweekly\b/i, 'weekly'],
    [/\bevery\s*month\b|\bmonthly\b/i, 'monthly'],
    [/\bevery\s*year\b|\byearly\b|\bannually\b/i, 'yearly'],
  ]
  for (const [re, repeat] of rules) if (re.test(input)) return { text: input.replace(re, ' '), repeat }
  return { text: input }
}

/** "#tags" inside an idea's text */
export function extractTags(text: string): string[] {
  const tags = new Set<string>()
  for (const m of text.matchAll(/(^|\s)#([\p{L}\p{N}_-]+)/gu)) tags.add(m[2].toLowerCase())
  return [...tags]
}
