import { t } from '../../i18n'
import { toKey } from '../../lib/dates'
import type { CalEvent, ColorName, Exam, Task } from '../../types'
import { isSnoozed } from '../tasks/logic'
import { hhmmToMin, minutesOf } from './time'

/**
 * One day as a single line: prayers, events (classes and calendar links too), timed
 * tasks, exams, the free gaps between them and, today, a "now" marker. All-day events
 * sit above the line.
 */

export type TimelineKind = 'event' | 'prayer' | 'task' | 'exam' | 'free' | 'now'

export interface TimelineItem {
  id: string
  kind: TimelineKind
  /** Minutes since midnight */
  start: number
  end?: number
  /** When it really ends, for one running past midnight (`end` is then midnight) */
  until?: number
  title: string
  place?: string
  color?: ColorName
  done?: boolean
  past?: boolean
  live?: boolean
  /** The event, task or exam it came from */
  refId?: string
  /** A class (School) */
  courseId?: string
  /** Read-only: from a calendar link */
  feed?: boolean
}

export interface TimelineInput {
  /** yyyy-MM-dd */
  day: string
  now: Date
  /** Events on that day (eventsOn) */
  events: CalEvent[]
  /** Tasks due that day, open or done; only timed ones are placed */
  tasks: Task[]
  exams: Exam[]
  /** Prayer times that day, when faith features are on */
  prayers?: { key: string; name: string; time: Date }[]
  /** Course id -> room, for classes without a location */
  rooms?: Record<string, string>
  /** Where free time is counted from and to (minutes); 08:00 to 22:00 by default */
  dayStart?: number
  dayEnd?: number
  /** Shortest gap worth showing, minutes */
  minGap?: number
}

export interface Timeline {
  allDay: TimelineItem[]
  items: TimelineItem[]
  isToday: boolean
}

/** Exams have no end time; assume this long when working out free time. */
export const EXAM_MINUTES = 120

const RANK: Record<TimelineKind, number> = { prayer: 0, exam: 1, event: 2, task: 3, now: 4, free: 5 }

export function buildTimeline(input: TimelineInput): Timeline {
  const { day, now } = input
  const today = toKey(now)
  const isToday = day === today
  const nowMin = isToday ? minutesOf(now) : day < today ? 24 * 60 : -1
  const dayStart = input.dayStart ?? 8 * 60
  const dayEnd = input.dayEnd ?? 22 * 60
  const minGap = input.minGap ?? 45

  const allDay: TimelineItem[] = []
  const items: TimelineItem[] = []
  const busy: [number, number][] = []

  for (const e of input.events) {
    const start = e.start ? hhmmToMin(e.start) : NaN
    if (!Number.isFinite(start)) {
      allDay.push({ id: `e-${e.id}`, kind: 'event', start: 0, title: e.title, place: e.location, color: e.color as ColorName, refId: e.id, courseId: e.courseId, feed: !!e.feedId })
      continue
    }
    const endRaw = e.end ? hhmmToMin(e.end) : NaN
    // Runs past midnight ("10pm–1am"): it's on for the rest of the day, as in now.ts.
    const overnight = Number.isFinite(endRaw) && (endRaw < start || (!!e.endDate && e.endDate > e.date))
    const end = overnight ? 24 * 60 : Number.isFinite(endRaw) && endRaw > start ? endRaw : start + 60
    busy.push([start, end])
    items.push({
      id: `e-${e.id}`,
      kind: 'event',
      start,
      end,
      until: overnight ? endRaw : undefined,
      title: e.title,
      place: e.location?.trim() || (e.courseId ? input.rooms?.[e.courseId] : undefined) || undefined,
      color: e.color as ColorName,
      refId: e.id,
      courseId: e.courseId,
      feed: !!e.feedId,
    })
  }

  for (const x of input.exams) {
    const start = x.time ? hhmmToMin(x.time) : NaN
    if (!Number.isFinite(start)) {
      allDay.push({ id: `x-${x.id}`, kind: 'exam', start: 0, title: t('Exam: {title}', { title: x.title }), place: x.room, color: 'rose', refId: x.id })
      continue
    }
    busy.push([start, start + EXAM_MINUTES])
    items.push({ id: `x-${x.id}`, kind: 'exam', start, title: t('Exam: {title}', { title: x.title }), place: x.room?.trim() || undefined, color: 'rose', refId: x.id })
  }

  for (const task of input.tasks) {
    // Steps belong to their task; one snoozed past this day isn't on it.
    if (task.parentId || task.due !== day || !task.dueTime || isSnoozed(task, day)) continue
    const start = hhmmToMin(task.dueTime)
    if (!Number.isFinite(start)) continue
    items.push({ id: `t-${task.id}`, kind: 'task', start, title: task.title, done: !!task.done, refId: task.id })
    // A moment, not a block: it splits free time so a gap never runs through it.
    busy.push([start, start])
  }

  for (const p of input.prayers ?? []) {
    if (Number.isNaN(p.time.getTime())) continue
    const start = minutesOf(p.time)
    items.push({ id: `p-${p.key}`, kind: 'prayer', start, title: p.name, color: 'violet' })
    busy.push([start, start])
  }

  // Free time between busy stretches (from now on, today).
  busy.sort((a, b) => a[0] - b[0])
  const windowStart = Math.min(dayStart, busy[0]?.[0] ?? dayStart)
  const windowEnd = Math.max(dayEnd, ...busy.map((b) => b[1]))
  let cursor = Math.max(windowStart, nowMin)
  const gaps: [number, number][] = []
  for (const [s, e] of busy) {
    if (e <= cursor) continue
    if (s - cursor >= minGap) gaps.push([cursor, s])
    cursor = Math.max(cursor, e)
  }
  if (windowEnd - cursor >= minGap) gaps.push([cursor, windowEnd])
  for (const [s, e] of gaps) {
    const current = isToday && s === nowMin
    items.push({ id: `free-${s}`, kind: 'free', start: s, end: e, title: current ? t('Free now') : t('Free'), live: current })
  }

  // Past and live, then the now marker.
  for (const it of items) {
    if (it.kind === 'free') continue
    const end = it.end ?? it.start
    it.past = end < nowMin || (it.end === undefined && it.start < nowMin)
    it.live = it.end !== undefined && it.start <= nowMin && nowMin < it.end
    if (it.live) it.past = false
  }
  if (isToday) items.push({ id: 'now', kind: 'now', start: nowMin, title: t('Now') })

  items.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start
    // The now marker goes before anything starting this very minute.
    if (a.kind === 'now') return -1
    if (b.kind === 'now') return 1
    return RANK[a.kind] - RANK[b.kind] || a.title.localeCompare(b.title)
  })
  return { allDay, items, isToday }
}

/** How many items are over (shown folded away on the hub). */
export function pastCount(t: Timeline): number {
  return t.items.filter((i) => i.past).length
}
