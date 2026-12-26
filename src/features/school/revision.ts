import { addDays, differenceInCalendarDays } from 'date-fns'
import { formatDateFns, t } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { fromKey, timeToMinutes, toKey } from '../../lib/dates'
import type { CalEvent, Course, Exam, Task } from '../../types'
import { dayItems } from '../calendar/expand'

/**
 * The revision planner: study sessions on the days before an exam, spread out with
 * more of them near the date, fitted around classes, events and other exams. Saved as
 * tasks (in a "Revision" list) so they show in Tasks, Today and reminders.
 */

/** A busy stretch of a day, in minutes since midnight. */
export interface Busy {
  start: number
  end: number
}

export interface PlannedSession {
  /** yyyy-MM-dd */
  date: string
  /** HH:mm */
  start: string
  end: string
  /** What to cover ('' when no topics were given). */
  topic: string
}

export interface PlanOptions {
  /** Today, yyyy-MM-dd */
  today: string
  /** Minutes since midnight right now: sessions today start after it. */
  nowMinutes: number
  examDate: string
  /** How many sessions to plan. */
  sessions: number
  /** Minutes per session. */
  length: number
  /** Study between these times, HH:mm. */
  from: string
  until: string
  /** Start at most this many days before the exam. */
  maxDays?: number
  /** Most sessions on one day. */
  perDay?: number
  /** What's already on each day. */
  busy: (day: string) => Busy[]
  topics?: string[]
}

export interface Plan {
  sessions: PlannedSession[]
  /** Sessions that didn't fit anywhere. */
  unplaced: number
  /** Days there were to plan on. */
  days: number
}

/** Breathing room around classes, events and between sessions. */
export const GAP_MINUTES = 15
export const MAX_DAYS = 14
export const PER_DAY = 3

const pad = (n: number) => String(n).padStart(2, '0')
export const minutesToTime = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`

/** The days to revise on: from up to `maxDays` before the exam to the day before it, never before today. */
export function revisionDays(today: string, examDate: string, maxDays = MAX_DAYS): string[] {
  const exam = fromKey(examDate)
  const days: string[] = []
  for (let i = maxDays; i >= 1; i--) {
    const key = toKey(addDays(exam, -i))
    if (key >= today) days.push(key)
  }
  return days
}

/** A sensible number of sessions for the days there are: most days, a few more near the end. */
export function suggestedSessions(days: number): number {
  if (days <= 0) return 0
  return Math.max(Math.min(days, 2), Math.min(12, Math.round(days * 0.8)))
}

/**
 * How many sessions go on each day: later days weigh up to three times as much as the
 * first, so revision builds up towards the exam. No day gets more than `perDay`.
 */
export function spreadSessions(days: number, sessions: number, perDay = PER_DAY): number[] {
  const counts = new Array<number>(days).fill(0)
  if (days === 0 || sessions <= 0) return counts
  const weights = counts.map((_, i) => (days === 1 ? 1 : 1 + (2 * i) / (days - 1)))
  const total = weights.reduce((a, b) => a + b, 0)
  const room = Math.min(sessions, days * perDay)
  for (let k = 0; k < room; k++) {
    const t = ((k + 0.5) / room) * total
    let acc = 0
    let day = days - 1
    for (let i = 0; i < days; i++) {
      acc += weights[i]
      if (acc >= t) {
        day = i
        break
      }
    }
    // Full: the nearest day with room, preferring the one closer to the exam.
    for (let d = 0; counts[day] >= perDay && d < days; d++) {
      const later = day + d
      const earlier = day - d
      if (later < days && counts[later] < perDay) day = later
      else if (earlier >= 0 && counts[earlier] < perDay) day = earlier
    }
    counts[day]++
  }
  return counts
}

/** The first free stretch of `length` minutes in [from, until] that keeps clear of `busy` (with a gap). */
export function firstFreeSlot(busy: Busy[], from: number, until: number, length: number, gap = GAP_MINUTES): number | null {
  const step = 15
  const start0 = Math.ceil(from / step) * step
  for (let s = start0; s + length <= until; s += step) {
    const e = s + length
    if (busy.every((b) => e + gap <= b.start || s >= b.end + gap)) return s
  }
  return null
}

/**
 * Topics as typed: one per line (or, on one line, separated by commas). Bullets and
 * numbers are dropped; "Limits ×2" (or x2) asks for two sessions on it.
 */
export function parseTopics(text: string): string[] {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const parts = lines.length === 1 ? lines[0].split(/[,;،؛]/) : lines
  const out: string[] = []
  for (const raw of parts) {
    // Matched with Arabic digits read as 0-9 (same length), so the topic itself stays as typed.
    let topic = raw.trim()
    topic = topic.slice(/^([-*•·]|\d+[.)])\s*/.exec(normalizeDigits(topic))?.[0].length ?? 0)
    let n = 1
    const times = /(?:\s+[x×]|×)\s*(\d+)$/i.exec(normalizeDigits(topic))
    if (times) {
      n = Math.max(1, Math.min(6, Number(times[1])))
      topic = topic.slice(0, times.index).trim()
    }
    if (!topic) continue
    for (let i = 1; i <= n; i++) out.push(i === 1 ? topic : t('{topic} (part {n})', { topic, n: i }))
  }
  return out
}

/** Back to text for the topics box: repeated parts become "×n". */
export function topicsText(topics: { title: string; sessions: number }[]): string {
  return topics.map((t) => (t.sessions > 1 ? `${t.title} ×${t.sessions}` : t.title)).join('\n')
}

/** Topics in session order: one each, several per session when there are more topics, then reviews. */
export function topicsForSessions(n: number, topics: string[] = []): string[] {
  const list = topics.map((x) => x.trim()).filter(Boolean)
  if (n <= 0) return []
  if (!list.length) return new Array<string>(n).fill('')
  if (n < list.length) {
    // Share the topics out in order, as evenly as possible.
    const out: string[] = []
    let i = 0
    for (let s = 0; s < n; s++) {
      const take = Math.ceil((list.length - i) / (n - s))
      out.push(list.slice(i, i + take).join(', '))
      i += take
    }
    return out
  }
  const out = [...list]
  const extra = n - list.length
  for (let j = 0; j < extra; j++) out.push(j === extra - 1 ? t('Final review') : t('Review: {topic}', { topic: list[j % list.length] }))
  return out
}

/** Plans the sessions. Pure: the caller says what's busy and when "now" is. */
export function planRevision(o: PlanOptions): Plan {
  const days = revisionDays(o.today, o.examDate, o.maxDays ?? MAX_DAYS)
  const perDay = Math.max(1, o.perDay ?? PER_DAY)
  const length = Math.max(15, Math.round(o.length))
  const from = timeToMinutes(o.from)
  const until = timeToMinutes(o.until)
  const counts = spreadSessions(days.length, Math.max(0, Math.round(o.sessions)), perDay)
  const placed = new Map<string, Busy[]>()
  const slots: { date: string; start: number }[] = []

  const startOf = (day: string) => {
    if (day !== o.today) return from
    // Today: from a quarter of an hour from now.
    return Math.max(from, Math.ceil((o.nowMinutes + GAP_MINUTES) / 15) * 15)
  }
  const tryPlace = (day: string): boolean => {
    const mine = placed.get(day) ?? []
    if (mine.length >= perDay) return false
    const s = firstFreeSlot([...o.busy(day), ...mine], startOf(day), until, length)
    if (s === null) return false
    placed.set(day, [...mine, { start: s, end: s + length }])
    slots.push({ date: day, start: s })
    return true
  }

  let missed = 0
  days.forEach((day, i) => {
    for (let k = 0; k < counts[i]; k++) if (!tryPlace(day)) missed++
  })
  // Days that were too full: put the rest on the nearest other days, latest first.
  let unplaced = Math.max(0, Math.round(o.sessions)) - counts.reduce((a, b) => a + b, 0)
  unplaced += missed
  const byNearEnd = [...days].reverse()
  while (unplaced > 0 && byNearEnd.some((d) => tryPlace(d))) unplaced--

  slots.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
  const topics = topicsForSessions(slots.length, o.topics)
  return {
    sessions: slots.map((s, i) => ({ date: s.date, start: minutesToTime(s.start), end: minutesToTime(s.start + length), topic: topics[i] })),
    unplaced,
    days: days.length,
  }
}

/* ---------- What's busy ---------- */

export const REVISION_PREFIX = 'rev-'

/** Revision tasks are saved with ids `rev-<exam id>-…`, so a plan can be found and redone. */
export function revisionPrefix(examId: string): string {
  return `${REVISION_PREFIX}${examId}-`
}

/** "60 min · …" in a revision task's notes -> 60 (in any language: the number comes first). */
export function sessionMinutes(task: Pick<Task, 'notes'>): number {
  const m = /^(\d+)\s/.exec(task.notes ?? '')
  return m ? Number(m[1]) : 60
}

/** Busy times on a day: timed events (classes too), exams (2 hours each) and other revision sessions. */
export function busyOn(day: string, data: { events: CalEvent[]; exams: Pick<Exam, 'id' | 'date' | 'time'>[]; tasks: Task[]; skipPrefix?: string }): Busy[] {
  const out: Busy[] = []
  // Day by day, so a shift past midnight or a longer event is busy on every day it touches.
  for (const { allDay, start, end } of dayItems(data.events, day)) {
    if (!allDay) out.push({ start, end: end > start ? end : start + 60 })
  }
  for (const x of data.exams) if (x.date === day && x.time) out.push({ start: timeToMinutes(x.time), end: timeToMinutes(x.time) + 120 })
  for (const t of data.tasks) {
    if (t.done || t.due !== day || !t.dueTime || !t.id.startsWith(REVISION_PREFIX)) continue
    if (data.skipPrefix && t.id.startsWith(data.skipPrefix)) continue
    const s = timeToMinutes(t.dueTime)
    out.push({ start: s, end: s + sessionMinutes(t) })
  }
  return out.sort((a, b) => a.start - b.start)
}

/* ---------- Saving as tasks ---------- */

export function sessionTitle(exam: Pick<Exam, 'title'>, course: Pick<Course, 'name' | 'code'> | undefined, topic: string): string {
  const what = course ? course.code?.trim() || course.name : exam.title
  if (topic) return t('Revise {what}: {topic}', { what, topic })
  return course ? t('Revise for {course} {exam}', { course: what, exam: exam.title }) : t('Revise for {exam}', { exam: exam.title })
}

/** The tasks a plan becomes (ids start with the exam's revision prefix; `stamp` keeps them apart from an older plan's). */
export function revisionTasks(
  exam: Pick<Exam, 'id' | 'title' | 'date'>,
  course: Pick<Course, 'name' | 'code'> | undefined,
  sessions: PlannedSession[],
  opts: { listId: string; now: number; stamp: string },
): Task[] {
  const on = formatDateFns(fromKey(exam.date), 'EEE d MMM')
  return sessions.map((s, i) => {
    const mins = Math.max(15, timeToMinutes(s.end) - timeToMinutes(s.start))
    return {
      id: `${revisionPrefix(exam.id)}${opts.stamp}-${i}`,
      title: sessionTitle(exam, course, s.topic),
      // The minutes as plain digits first, for sessionMinutes.
      notes: t('{mins} min · for {exam} on {date}', { mins: String(mins), exam: exam.title, date: on }),
      listId: opts.listId,
      due: s.date,
      dueTime: s.start,
      priority: 2,
      done: 0,
      createdAt: opts.now + i,
      updatedAt: opts.now,
    }
  })
}

/** Done and total sessions of an exam's plan. */
export function revisionProgress(examId: string, tasks: Pick<Task, 'id' | 'done'>[]): { done: number; total: number } {
  const mine = tasks.filter((t) => t.id.startsWith(revisionPrefix(examId)))
  return { done: mine.filter((t) => t.done).length, total: mine.length }
}

/** Days until the exam (0 = today). */
export function daysUntil(examDate: string, today: string): number {
  return differenceInCalendarDays(fromKey(examDate), fromKey(today))
}
