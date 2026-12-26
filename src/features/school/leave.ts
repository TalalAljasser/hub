import { addDays } from 'date-fns'
import { t, tn } from '../../i18n'
import { eventsOn, formatTime, fromKey, timeToMinutes, toKey } from '../../lib/dates'
import type { Reminder } from '../../lib/reminders'
import type { CalEvent, Course, Exam } from '../../types'
import { dayItems } from '../calendar/expand'
import { durationMin } from '../calendar/time'

/**
 * Leave-by alerts: for each of a day's events, classes and exams that has a place,
 * when to set off (its start minus the travel time), a push reminder at that time and
 * a link to directions.
 */

export interface LeaveItem {
  kind: 'event' | 'class' | 'exam'
  id: string
  title: string
  /** yyyy-MM-dd */
  date: string
  /** HH:mm */
  start: string
  location: string
  /** Minutes to get there. */
  travel: number
  /** When to leave, ms since epoch. */
  leaveAt: number
  startAt: number
  courseId?: string
}

const ONLINE = /\b(zoom|teams|meet\.google|google meet|skype|webex|online|virtual|remote)\b|https?:\/\/|www\./i

// The same in Arabic, allowing و / ال / ب / ل in front but not inside longer words (زومرد).
const ONLINE_AR = /(?<!\p{L})و?(?:بال|ال|ب|ل)?(?:أونلاين|اونلاين|عن\s+بعد|زوم|تيمز|افتراضي(?:ة|ا)?)(?!\p{L})/u

/** A place you have to get to (not "Zoom", "Microsoft Teams Meeting", a link…). */
export function isPlace(location: string | undefined): location is string {
  const l = location?.trim()
  // Vowel marks and stretching off first: "عن بُعد" is "عن بعد".
  return !!l && !ONLINE.test(l) && !ONLINE_AR.test(l.replace(/[\u064B-\u065F\u0670\u0640]/g, ''))
}

function at(day: string, time: string): number {
  const d = fromKey(day)
  const m = timeToMinutes(time)
  d.setHours(Math.floor(m / 60), m % 60, 0, 0)
  return d.getTime()
}

/** Travel minutes for something of this course: its own setting, else the default. */
export function travelFor(courseId: string | undefined, courses: Map<string, Pick<Course, 'travelMinutes'>>, fallback: number): number {
  const own = courseId ? courses.get(courseId)?.travelMinutes : undefined
  const n = typeof own === 'number' && Number.isFinite(own) && own >= 0 ? own : fallback
  return Math.max(0, Math.min(600, Math.round(n)))
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * The day's leave-by times, soonest first. Something right after another thing at the
 * same place gets none (you're already there).
 */
export function leaveByOn(
  day: string,
  data: { events: CalEvent[]; exams: Exam[]; courses: Pick<Course, 'id' | 'travelMinutes' | 'room'>[] },
  defaultTravel: number,
): LeaveItem[] {
  const courses = new Map(data.courses.map((c) => [c.id, c]))
  const timed = eventsOn(data.events, day).filter((e) => e.start)
  // Everything with a time and place that day: to check "already there".
  const stays: { location: string; start: number; end: number }[] = []
  const items: LeaveItem[] = []
  // Still running from the day before (a night shift): you're there too.
  for (const s of dayItems(data.events, day)) {
    if (!s.allDay && s.fromPrev && isPlace(s.occ.ev.location)) stays.push({ location: s.occ.ev.location.trim(), start: -1, end: s.end })
  }

  for (const e of timed) {
    const start = timeToMinutes(e.start!)
    const end = start + durationMin(e)
    if (!isPlace(e.location)) continue
    const location = e.location.trim()
    stays.push({ location, start, end })
    const travel = travelFor(e.courseId, courses, defaultTravel)
    const startAt = at(day, e.start!)
    items.push({
      kind: e.courseId ? 'class' : 'event',
      id: e.id,
      title: e.title,
      date: day,
      start: e.start!,
      location,
      travel,
      startAt,
      leaveAt: startAt - travel * 60_000,
      ...(e.courseId ? { courseId: e.courseId } : {}),
    })
  }
  for (const x of data.exams) {
    if (x.date !== day || !x.time || !isPlace(x.room)) continue
    const location = x.room.trim()
    const start = timeToMinutes(x.time)
    stays.push({ location, start, end: start + 120 })
    const travel = travelFor(x.courseId, courses, defaultTravel)
    const startAt = at(day, x.time)
    items.push({
      kind: 'exam',
      id: x.id,
      title: x.title,
      date: day,
      start: x.time,
      location,
      travel,
      startAt,
      leaveAt: startAt - travel * 60_000,
      ...(x.courseId ? { courseId: x.courseId } : {}),
    })
  }

  return items
    .filter((it) => {
      if (it.travel <= 0) return false
      const start = timeToMinutes(it.start)
      const leave = start - it.travel
      // Still at the same place when you'd have to leave: no alert.
      return !stays.some((s) => s.start < start && s.end >= leave && same(s.location, it.location))
    })
    .sort((a, b) => a.leaveAt - b.leaveAt)
}

/** The reminder for a leave-by time. */
export function leaveReminder(it: LeaveItem): Reminder {
  const url = it.kind === 'exam' ? '#/school?tab=exams' : it.kind === 'class' ? '#/school' : `#/calendar?d=${it.date}`
  return {
    at: it.leaveAt,
    title: t('Time to leave: {title}', { title: it.title }),
    body: tn(it.travel, 'Starts {time} · {place} ({n} min away)', 'Starts {time} · {place} ({n} min away)', { time: formatTime(it.start), place: it.location }),
    url,
    tag: `leave:${it.kind}:${it.id}:${it.date}`.slice(0, 80),
  }
}

/** Leave-by reminders from `now` for `days` days. */
export function leaveReminders(
  data: { events: CalEvent[]; exams: Exam[]; courses: Pick<Course, 'id' | 'travelMinutes' | 'room'>[] },
  defaultTravel: number,
  now: Date,
  days: number,
): Reminder[] {
  const out: Reminder[] = []
  const after = now.getTime() - 2 * 60_000
  for (let i = 0; i < days; i++) {
    for (const it of leaveByOn(toKey(addDays(now, i)), data, defaultTravel)) if (it.leaveAt > after) out.push(leaveReminder(it))
  }
  return out
}

/** iPhone, iPad and Mac open Apple Maps; everything else Google Maps. */
export function isAppleDevice(ua: string): boolean {
  return /iPhone|iPad|iPod|Macintosh/.test(ua)
}

/**
 * A maps search for the place, with your city added when it isn't in it already (a
 * room name alone finds nothing). Apple Maps on Apple devices, Google Maps otherwise.
 */
export function directionsUrl(location: string, opts: { apple: boolean; city?: string }): string {
  const city = opts.city?.trim()
  const q = city && !location.toLowerCase().includes(city.toLowerCase()) ? `${location.trim()}, ${city}` : location.trim()
  const enc = encodeURIComponent(q)
  return opts.apple ? `https://maps.apple.com/?q=${enc}` : `https://www.google.com/maps/search/?api=1&query=${enc}`
}

/** "in 25 min", "in 1 h 5 min", "now", "5 min ago" */
export function untilLabel(ms: number, nowMs: number): string {
  const mins = Math.round((ms - nowMs) / 60_000)
  if (mins === 0) return t('now')
  const abs = Math.abs(mins)
  const h = Math.floor(abs / 60)
  const m = abs % 60
  const text = h ? (m ? t('{h} h {m} min', { h, m }) : t('{h} h', { h })) : t('{m} min', { m })
  return mins > 0 ? t('in {time}', { time: text }) : t('{time} ago', { time: text })
}
