import { addDays, format } from 'date-fns'
import type { CalEvent, Task, TaskList } from '../types'
import { eventsOn, formatClock, formatTime, fromKey, toKey } from './dates'
import { prayerTimesFor, type PrayerSettings } from './prayer'

/** One notification, sent by the reminder server at `at` (ms since epoch). */
export interface Reminder {
  at: number
  title: string
  body: string
  /** Where tapping the notification opens the app, e.g. '#/tasks'. */
  url: string
  tag: string
}

/** How far ahead the app plans reminders; it re-plans whenever it's opened. */
export const REMINDER_DAYS = 14
export const EVENT_LEAD_MINUTES = 10
export const MORNING_TIME = '08:00'

function dateAt(key: string, time: string): number {
  const d = fromKey(key)
  const [h, m] = time.split(':').map(Number)
  d.setHours(h, m, 0, 0)
  return d.getTime()
}

function someOf(names: string[], max = 3): string {
  return names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} +${names.length - max} more`
}

/**
 * Reminders for tasks and events (shared by every device):
 * - tasks with a time: when they're due
 * - events with a time: 10 minutes before
 * - each morning at 8: the day's tasks and events, if there are any
 */
export function buildSchedule(
  { tasks, events, lists }: { tasks: Task[]; events: CalEvent[]; lists: TaskList[] },
  now: Date = new Date(),
  days: number = REMINDER_DAYS,
): Reminder[] {
  const out: Reminder[] = []
  const after = now.getTime() + 30_000
  const add = (r: Reminder) => {
    if (r.at > after) out.push(r)
  }
  const open = tasks.filter((t) => !t.done)
  const listName = new Map(lists.map((l) => [l.id, l.name]))

  for (let i = 0; i < days; i++) {
    const key = toKey(addDays(now, i))
    const due = open
      .filter((t) => t.due === key)
      .sort((a, b) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99') || b.priority - a.priority)
    const evs = eventsOn(events, key)

    // Morning summary
    const lines: string[] = []
    if (due.length) {
      const names = due.map((t) => (t.dueTime ? `${t.title} (${formatTime(t.dueTime)})` : t.title))
      lines.push(`${due.length === 1 ? 'Task' : `${due.length} tasks`}: ${someOf(names)}`)
    }
    if (evs.length) {
      const names = evs.map((e) => (e.start ? `${e.title} ${formatTime(e.start)}` : e.title))
      lines.push(`${evs.length === 1 ? 'Event' : `${evs.length} events`}: ${someOf(names)}`)
    }
    if (lines.length) {
      const overdue = open.filter((t) => t.due && t.due < key).length
      if (overdue) lines.push(`${overdue} overdue`)
      add({
        at: dateAt(key, MORNING_TIME),
        title: `Today · ${format(fromKey(key), 'EEE d MMM')}`,
        body: lines.join('\n'),
        url: '#/',
        tag: `day-${key}`,
      })
    }

    for (const t of due) {
      if (!t.dueTime) continue
      const list = t.listId ? listName.get(t.listId) : undefined
      add({
        at: dateAt(key, t.dueTime),
        title: t.title,
        body: ['Due now', list].filter(Boolean).join(' · '),
        url: '#/tasks',
        tag: `task-${t.id}`,
      })
    }

    for (const e of evs) {
      if (!e.start) continue
      const when = e.end ? `${formatTime(e.start)}–${formatTime(e.end)}` : formatTime(e.start)
      add({
        at: dateAt(key, e.start) - EVENT_LEAD_MINUTES * 60_000,
        title: e.title,
        body: [`In ${EVENT_LEAD_MINUTES} minutes`, when, e.location].filter(Boolean).join(' · '),
        url: `#/calendar?d=${key}`,
        tag: `event-${e.id}-${key}`,
      })
    }
  }
  return out.sort((a, b) => a.at - b.at)
}

/** A reminder at each of the five prayers (worked out on this device, for this device). */
export function buildPrayerSchedule(s: PrayerSettings, now: Date = new Date(), days: number = REMINDER_DAYS): Reminder[] {
  const out: Reminder[] = []
  const after = now.getTime() + 30_000
  for (let i = 0; i < days; i++) {
    const day = addDays(now, i)
    const times = prayerTimesFor(s, day)
    if (!times) return []
    for (const p of times) {
      if (!p.isPrayer || p.time.getTime() <= after) continue
      out.push({
        at: p.time.getTime(),
        title: `Time for ${p.name}`,
        body: [formatClock(p.time), s.place].filter(Boolean).join(' · '),
        url: '#/prayer',
        tag: `prayer-${toKey(day)}-${p.key}`,
      })
    }
  }
  return out
}

/** Short fingerprint of some data, to skip uploading reminders that haven't changed. */
export function fingerprint(value: unknown): string {
  const s = JSON.stringify(value)
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return `${(h >>> 0).toString(16)}-${s.length}`
}
