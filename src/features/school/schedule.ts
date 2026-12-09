import { addDays, differenceInCalendarDays, getDay } from 'date-fns'
import { LOCALE, formatDateFns, t, tn } from '../../i18n'
import { addMinutesToTime, eventsOn, formatTime, fromKey, timeToMinutes, toKey } from '../../lib/dates'
import type { CalEvent, Course, Exam } from '../../types'
import { DAY_MIN, daysBetween, durationMin, toMin } from '../calendar/time'

/**
 * School's week (the timetable's "This week" and study stats) runs Sunday to Saturday.
 * The Calendar starts its weeks on the device's usual first day instead.
 */

/** A Sunday, to name the days of the week from. */
const SUNDAY = new Date(2023, 0, 1)

/** 0 = Sunday … 6 = Saturday -> 'Sunday' … 'Saturday', in the app's language. */
export const dayName = (day: number) => formatDateFns(addDays(SUNDAY, day), 'EEEE')

/** 0 = Sunday … 6 = Saturday -> 'Sun' … 'Sat', in the app's language. */
export const shortDay = (day: number) => formatDateFns(addDays(SUNDAY, day), 'EEE')

const dayList = new Intl.ListFormat(LOCALE, { style: 'short', type: 'unit' })

/* ---------- Class times (stored as weekly calendar events) ---------- */

/** One weekly class time as edited in the course sheet. */
export interface SessionDraft {
  /** The calendar event it's saved as (missing for new ones). */
  eventId?: string
  /** 0 = Sunday ... 6 = Saturday */
  day: number
  start: string
  end: string
  /** Only when it differs from the course's room. */
  room: string
}

/** First date on or after `from` (yyyy-MM-dd) that falls on `day` (0 = Sunday). */
export function nextDateOnWeekday(from: string, day: number): string {
  const d = fromKey(from)
  return toKey(addDays(d, (day - getDay(d) + 7) % 7))
}

export function classTitle(course: Pick<Course, 'name' | 'code'>): string {
  const code = course.code?.trim()
  return code ? `${code} · ${course.name.trim()}` : course.name.trim()
}

/** The course sheet's view of a course's class events. */
export function sessionsFromEvents(events: CalEvent[], course: Pick<Course, 'room'>): SessionDraft[] {
  return events
    .filter((e) => e.start)
    .map((e) => ({
      eventId: e.id,
      day: getDay(fromKey(e.date)),
      start: e.start!,
      end: e.end ?? addMinutesToTime(e.start!, 60),
      room: e.location && e.location !== (course.room ?? '') ? e.location : '',
    }))
    .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start))
}

/**
 * Works out which calendar events a course's class times become: one weekly event
 * per class time, titled and coloured after the course. Unchanged weekdays keep
 * their first date; new or moved ones start on the next matching day from today.
 * Archived courses have no classes.
 */
export function planClassEvents(
  course: Course,
  sessions: SessionDraft[],
  existing: CalEvent[],
  opts: { today: string; now: number; until?: string; makeId: () => string },
): { put: CalEvent[]; remove: string[] } {
  if (course.archived) return { put: [], remove: existing.map((e) => e.id) }
  const keep = new Set(sessions.map((s) => s.eventId).filter(Boolean))
  const remove = existing.filter((e) => !keep.has(e.id)).map((e) => e.id)
  const put = sessions.map((s) => {
    const prev = existing.find((e) => e.id === s.eventId)
    const date = prev && getDay(fromKey(prev.date)) === s.day ? prev.date : nextDateOnWeekday(opts.today, s.day)
    const end = s.end && s.end > s.start ? s.end : addMinutesToTime(s.start, 60)
    const ev: CalEvent = {
      id: prev?.id ?? opts.makeId(),
      title: classTitle(course),
      date,
      start: s.start,
      end,
      location: s.room.trim() || course.room?.trim() || undefined,
      notes: prev?.notes,
      color: course.color,
      repeat: 'weekly',
      repeatUntil: opts.until || undefined,
      courseId: course.id,
      createdAt: prev?.createdAt ?? opts.now,
      updatedAt: opts.now,
    }
    for (const k of ['location', 'notes', 'repeatUntil'] as const) if (ev[k] === undefined) delete ev[k]
    return ev
  })
  return { put, remove }
}

/** When a course meets, e.g. "Sun, Tue 10:00 AM · Thu 1:00 PM". */
export function sessionSummary(events: CalEvent[]): string {
  const byStart = new Map<string, Set<number>>()
  for (const e of events) {
    if (!e.start) continue
    byStart.set(e.start, (byStart.get(e.start) ?? new Set()).add(getDay(fromKey(e.date))))
  }
  return [...byStart.entries()]
    .map(([start, days]) => ({ start, days: [...days].sort((a, b) => a - b) }))
    .sort((a, b) => a.days[0] - b.days[0] || a.start.localeCompare(b.start))
    .map(({ start, days }) => `${dayList.format(days.map(shortDay))} ${formatTime(start)}`)
    .join(' · ')
}

/* ---------- Timetable ---------- */

export interface ClassSlot {
  ev: CalEvent
  /** The day it happens, yyyy-MM-dd */
  key: string
}

/** The class on now (if any) and the next one to start in the coming week. */
export function nowAndNext(events: CalEvent[], now: Date): { current?: ClassSlot; next?: ClassSlot } {
  const mins = now.getHours() * 60 + now.getMinutes()
  const today = toKey(now)
  const timed = (key: string) => eventsOn(events, key).filter((e) => e.start)
  const todays = timed(today)
  // One that started yesterday and runs past midnight counts too.
  const yesterday = toKey(addDays(now, -1))
  const lateLive = timed(yesterday).find((e) => e.end && toMin(e.start!) + durationMin(e) > DAY_MIN + mins)
  const live = todays.find((e) => e.end && toMin(e.start!) <= mins && mins < toMin(e.start!) + durationMin(e))
  let next: ClassSlot | undefined
  const later = todays.find((e) => timeToMinutes(e.start!) > mins)
  if (later) next = { ev: later, key: today }
  for (let i = 1; !next && i <= 7; i++) {
    const key = toKey(addDays(now, i))
    const first = timed(key)[0]
    if (first) next = { ev: first, key }
  }
  const current = live ? { ev: live, key: today } : lateLive ? { ev: lateLive, key: yesterday } : undefined
  return { current, next }
}

/** Has this class finished (for dimming earlier classes)? One past midnight finishes the next day. */
export function isOver(ev: CalEvent, key: string, now: Date): boolean {
  const today = toKey(now)
  if (key > today) return false
  if (!ev.start) return key < today
  const end = toMin(ev.start) + (ev.end ? durationMin(ev) : 0)
  return end <= daysBetween(key, today) * DAY_MIN + now.getHours() * 60 + now.getMinutes()
}

/* ---------- Exams ---------- */

export type Urgency = 'now' | 'soon' | 'week' | 'later' | 'past'

/** "today 9:00 AM", "tomorrow", "in 5 days", "in 3 weeks", with how urgent it is. */
export function examCountdown(exam: Pick<Exam, 'date' | 'time'>, now: Date): { label: string; urgency: Urgency } {
  const days = differenceInCalendarDays(fromKey(exam.date), now)
  const at = exam.time ? formatTime(exam.time) : ''
  if (days < 0) return { label: days === -1 ? t('yesterday') : tn(-days, '{n} day ago', '{n} days ago'), urgency: 'past' }
  if (days === 0) return { label: at ? t('today {time}', { time: at }) : t('today'), urgency: 'now' }
  if (days === 1) return { label: at ? t('tomorrow {time}', { time: at }) : t('tomorrow'), urgency: 'now' }
  const inDays = tn(days, 'in {n} day', 'in {n} days')
  if (days <= 3) return { label: inDays, urgency: 'soon' }
  if (days <= 7) return { label: inDays, urgency: 'week' }
  if (days < 14) return { label: inDays, urgency: 'later' }
  if (days < 60) return { label: tn(Math.floor(days / 7), 'in {n} week', 'in {n} weeks'), urgency: 'later' }
  return { label: tn(Math.floor(days / 30), 'in {n} month', 'in {n} months'), urgency: 'later' }
}

const byWhen = (a: Pick<Exam, 'date' | 'time'>, b: Pick<Exam, 'date' | 'time'>) =>
  a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99')

/** Upcoming (today on, soonest first) and past (most recent first) exams. */
export function splitExams<T extends Pick<Exam, 'date' | 'time'>>(exams: T[], today: string): { upcoming: T[]; past: T[] } {
  const upcoming = exams.filter((e) => e.date >= today).sort(byWhen)
  const past = exams
    .filter((e) => e.date < today)
    .sort(byWhen)
    .reverse()
  return { upcoming, past }
}
