import * as chrono from 'chrono-node/en'
import { addDays } from 'date-fns'
import { addMinutesToTime, firstOccurrenceFrom, fromKey, isWeekday, nextOccurrence, toKey, toTime } from './dates'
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
  const results = chrono.parse(text, now, { forwardDate: true })
  if (results.length > 0) {
    const r = results[0]
    due = toKey(r.start.date())
    if (r.start.isCertain('hour')) dueTime = toTime(r.start.date())
    text = cutDatePhrase(text, r.index, r.text)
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
  const results = chrono.parse(text, now, { forwardDate: true })
  if (results.length > 0) {
    const r = results[0]
    date = toKey(r.start.date())
    hasDate = r.start.isCertain('day') || r.start.isCertain('weekday') || /\b(today|tonight|tomorrow)\b/i.test(r.text)
    if (r.start.isCertain('hour')) {
      start = toTime(r.start.date())
      end = r.end && r.end.isCertain('hour') ? toTime(r.end.date()) : addMinutesToTime(start, 60)
      // "dinner 7pm-1am": it ends the next day.
      overnight = end <= start
    }
    text = cutDatePhrase(text, r.index, r.text)
  }
  if (repeat) {
    hasDate = true
    if (results.length === 0) date = firstOccurrenceFrom(now, repeat)
    if (repeat === 'weekdays') date = onWeekday(date)
  }
  const endDate = overnight ? toKey(addDays(fromKey(date), 1)) : undefined
  return { title: squash(text) || squash(input), date, start, end, endDate, repeat, hasDate }
}

/**
 * Repeat words, shared by tasks and events: "every monday" (keeps "monday" so the date
 * parser picks the day), "every weekday", "daily", "every week"/"weekly", "monthly", "yearly".
 */
function takeRepeat(input: string): { text: string; repeat?: Repeat } {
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
