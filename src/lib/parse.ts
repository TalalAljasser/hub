import * as chrono from 'chrono-node/en'
import { addMinutesToTime, firstOccurrenceFrom, toKey, toTime } from './dates'
import type { Priority, Repeat } from '../types'

export interface ParsedTask {
  title: string
  due?: string
  dueTime?: string
  priority: Priority
  repeat?: Repeat
  /** Name after a #, e.g. "#school" -> "school" */
  listName?: string
}

const WEEKDAY = '(mon|tue|tues|wed|wednes|thu|thur|thurs|fri|sat|satur|sun)(day)?'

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
 *   "submit essay by dec 12 #school p1"
 */
export function parseTask(input: string, now: Date = new Date()): ParsedTask {
  let text = ` ${input} `
  let priority: Priority = 0
  let repeat: Repeat | undefined
  let listName: string | undefined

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

  // "every monday" -> weekly, keep "monday" so the date parser picks the day
  const everyDay = new RegExp(`\\bevery\\s+(${WEEKDAY})\\b`, 'i')
  if (everyDay.test(text)) {
    repeat = 'weekly'
    text = text.replace(everyDay, (_m, day: string) => day)
  } else {
    const rules: [RegExp, Repeat][] = [
      [/\bevery\s*weekdays?\b|\bweekdays\b/i, 'weekdays'],
      [/\bevery\s*day\b|\bdaily\b/i, 'daily'],
      [/\bevery\s*week\b|\bweekly\b/i, 'weekly'],
      [/\bevery\s*month\b|\bmonthly\b/i, 'monthly'],
      [/\bevery\s*year\b|\byearly\b|\bannually\b/i, 'yearly'],
    ]
    for (const [re, r] of rules) {
      if (re.test(text)) {
        repeat = r
        text = text.replace(re, ' ')
        break
      }
    }
  }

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

  const title = squash(text) || squash(input)
  return { title, due, dueTime, priority, repeat, listName }
}

export interface ParsedEvent {
  title: string
  date: string
  start?: string
  end?: string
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
  let text = ` ${input} `
  let repeat: Repeat | undefined
  const everyDay = new RegExp(`\\bevery\\s+(${WEEKDAY})\\b`, 'i')
  if (everyDay.test(text)) {
    repeat = 'weekly'
    text = text.replace(everyDay, (_m, day: string) => day)
  } else if (/\bevery\s*weekdays?\b/i.test(text)) {
    repeat = 'weekdays'
    text = text.replace(/\bevery\s*weekdays?\b/i, ' ')
  } else if (/\bevery\s*day\b|\bdaily\b/i.test(text)) {
    repeat = 'daily'
    text = text.replace(/\bevery\s*day\b|\bdaily\b/i, ' ')
  }

  let date = toKey(now)
  let hasDate = false
  let start: string | undefined
  let end: string | undefined
  const results = chrono.parse(text, now, { forwardDate: true })
  if (results.length > 0) {
    const r = results[0]
    date = toKey(r.start.date())
    hasDate = r.start.isCertain('day') || r.start.isCertain('weekday') || /\b(today|tonight|tomorrow)\b/i.test(r.text)
    if (r.start.isCertain('hour')) {
      start = toTime(r.start.date())
      end = r.end && r.end.isCertain('hour') ? toTime(r.end.date()) : addMinutesToTime(start, 60)
    }
    text = cutDatePhrase(text, r.index, r.text)
  }
  if (repeat) {
    hasDate = true
    if (results.length === 0) date = firstOccurrenceFrom(now, repeat)
  }
  return { title: squash(text) || squash(input), date, start, end, repeat, hasDate }
}

/** "#tags" inside an idea's text */
export function extractTags(text: string): string[] {
  const tags = new Set<string>()
  for (const m of text.matchAll(/(^|\s)#([\p{L}\p{N}_-]+)/gu)) tags.add(m[2].toLowerCase())
  return [...tags]
}
