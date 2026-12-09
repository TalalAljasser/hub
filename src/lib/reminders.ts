import { addDays, addMonths, addWeeks, addYears, differenceInCalendarDays, format, getDaysInMonth, isLeapYear } from 'date-fns'
import type { CalEvent, Course, Cycle, Exam, Expiry, Person, Subscription, Task, TaskList } from '../types'
import { dayKeyOf, eventsOn, formatClock, formatTime, fromKey, hijriMonth, toKey } from './dates'
import { isLate, showDay } from '../features/tasks/logic'
import { DEFAULT_REMINDER_PREFS, type ReminderPrefs } from './prefs'
import { prayerTimesFor, type PrayerSettings } from './prayer'

/** One notification, sent by the reminder server at `at` (ms since epoch). */
export interface Reminder {
  at: number
  title: string
  body: string
  /** Where tapping the notification opens the app, e.g. '#/tasks'. */
  url: string
  tag: string
  /** Number to put on the app icon when this arrives. */
  badge?: number
}

export interface ScheduleData {
  tasks: Task[]
  events: CalEvent[]
  lists: TaskList[]
  exams?: Exam[]
  courses?: Course[]
  subscriptions?: Subscription[]
  expiries?: Expiry[]
  people?: Person[]
  /** The bank link (Revolut): banks ask you to re-approve every few months. */
  bankLink?: { name: string; until: string }
}

/** How far ahead the app plans reminders; it re-plans whenever it's opened. */
export const REMINDER_DAYS = 14
export const EVENT_LEAD_MINUTES = 10
export const MORNING_TIME = '08:00'
export const SUHOOR_LEAD = 45

/**
 * Reminders from the last couple of minutes are still uploaded: the server sends each
 * one from the cron run for its own minute only (never twice), and a run can start a few
 * seconds late, so dropping them could lose e.g. an 08:00 summary uploaded at 07:59:45.
 */
const KEEP_PAST_MS = 2 * 60_000

function dateAt(key: string, time: string): number {
  const d = fromKey(key)
  const [h, m] = time.split(':').map(Number)
  d.setHours(h, m, 0, 0)
  return d.getTime()
}

/**
 * The next renewal on or after `today`, moving a past date forward by its cycle. Counted
 * from the start so the 31st doesn't drift to the 28th; `day` (the day of the month it
 * renews on, if known) puts it back on the 31st after a short month.
 */
export function nextRenewal(next: string, cycle: Cycle, today: string, day?: number): string {
  const start = fromKey(next)
  const at = (n: number) => {
    const d = cycle === 'weekly' ? addWeeks(start, n) : cycle === 'yearly' ? addYears(start, n) : addMonths(start, n)
    if (cycle !== 'weekly' && day && day > d.getDate()) d.setDate(Math.min(day, getDaysInMonth(d)))
    return toKey(d)
  }
  let key = next
  for (let i = 1; i <= 600 && key < today; i++) key = at(i)
  return key
}

/** Is `key` (yyyy-MM-dd) this person's birthday? 29 Feb counts as 28 Feb in other years. */
export function isBirthday(birthday: string, key: string): boolean {
  if (key.slice(5) === birthday) return true
  return birthday === '02-29' && key.slice(5) === '02-28' && !isLeapYear(fromKey(key))
}

function inDays(n: number): string {
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`
}

/**
 * When a task's early reminder goes: `minutes` before its due time, or for a task with
 * no time, at the morning time that many whole days before (at least one; "1 hour before"
 * an all-day task means the morning before, as the morning summary already covers the day).
 */
export function earlyAt(due: string, dueTime: string | undefined, minutes: number, morning: string): number {
  if (dueTime) return dateAt(due, dueTime) - minutes * 60_000
  const days = Math.max(1, Math.ceil(minutes / 1440))
  return dateAt(toKey(addDays(fromKey(due), -days)), morning)
}

/** "Due in 2 hours · 17:00", "Due tomorrow", "Due in 7 days · 09:00" */
function earlyText(due: string, dueTime: string | undefined, minutes: number, at: number): string {
  const time = dueTime ? formatTime(dueTime) : ''
  let when: string
  if (dueTime && minutes < 1440) {
    when = minutes % 60 === 0 ? `in ${minutes / 60} hour${minutes === 60 ? '' : 's'}` : `in ${minutes} minutes`
  } else {
    when = inDays(differenceInCalendarDays(fromKey(due), new Date(at)))
  }
  return [`Due ${when}`, time].filter(Boolean).join(' · ')
}

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: amount % 1 ? 2 : 0 }).format(amount)
  } catch {
    return `${amount} ${currency}`
  }
}

function someOf(names: string[], max = 3): string {
  return names.length <= max ? names.join(', ') : `${names.slice(0, max).join(', ')} +${names.length - max} more`
}

/**
 * Reminders shared by every device (times come from Settings → Notifications):
 * - each morning: the day's tasks, events, exams and birthdays (with the icon badge)
 * - tasks with a time: when they're due; events: a few minutes before
 * - tasks with an early reminder (Task.remindBefore): that long before, too
 * - exams: a week before, the evening before, and an hour before
 * - subscription renewals, expiring documents and birthdays, a few days ahead
 * - bedtime: a wind-down reminder
 */
export function buildSchedule(
  data: ScheduleData,
  now: Date = new Date(),
  days: number = REMINDER_DAYS,
  prefs: ReminderPrefs = DEFAULT_REMINDER_PREFS,
): Reminder[] {
  const { tasks, events, lists } = data
  const out: Reminder[] = []
  const after = now.getTime() - KEEP_PAST_MS
  const add = (r: Reminder) => {
    if (r.at > after) out.push(r)
  }
  const morning = prefs.morning || MORNING_TIME
  const lead = Math.max(0, prefs.eventLead ?? EVENT_LEAD_MINUTES)
  // Steps (sub-tasks) belong to their task, so only top-level tasks remind.
  const open = tasks.filter((t) => !t.done && !t.parentId)
  const listName = new Map(lists.map((l) => [l.id, l.name]))
  const courseName = new Map((data.courses ?? []).map((c) => [c.id, c.code || c.name]))
  const today = toKey(now)
  const people = (data.people ?? []).filter((p) => p.birthday)
  const exams = prefs.exams ? (data.exams ?? []) : []

  for (let i = 0; i < days; i++) {
    const key = toKey(addDays(now, i))
    // A snoozed task counts on the day it comes back (see features/tasks/logic.ts).
    const due = open
      .filter((t) => showDay(t) === key)
      .sort((a, b) => (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99') || b.priority - a.priority)
    const evs = eventsOn(events, key)
    const examsToday = exams.filter((e) => e.date === key)
    const birthdays = prefs.birthdays ? people.filter((p) => isBirthday(p.birthday!, key)) : []

    // Morning summary
    if (prefs.morning) {
      const lines: string[] = []
      if (examsToday.length) lines.push(`Exam: ${someOf(examsToday.map((e) => (e.time ? `${e.title} ${formatTime(e.time)}` : e.title)))}`)
      if (due.length) {
        const names = due.map((t) => (t.dueTime ? `${t.title} (${formatTime(t.dueTime)})` : t.title))
        lines.push(`${due.length === 1 ? 'Task' : `${due.length} tasks`}: ${someOf(names)}`)
      }
      if (evs.length) {
        const names = evs.map((e) => (e.start ? `${e.title} ${formatTime(e.start)}` : e.title))
        lines.push(`${evs.length === 1 ? 'Event' : `${evs.length} events`}: ${someOf(names)}`)
      }
      if (birthdays.length) lines.push(`Birthday: ${birthdays.map((p) => p.name).join(', ')}`)
      const overdue = open.filter((t) => isLate(t, key)).length
      if (lines.length) {
        if (overdue) lines.push(`${overdue} overdue`)
        add({
          at: dateAt(key, morning),
          title: `Today · ${format(fromKey(key), 'EEE d MMM')}`,
          body: lines.join('\n'),
          url: '#/',
          tag: `day-${key}`,
          badge: due.length + overdue,
        })
      }
    }

    for (const t of due) {
      // Snoozed past its due time on purpose: no "Due now".
      if (!t.dueTime || t.due !== key) continue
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
        at: dateAt(key, e.start) - lead * 60_000,
        title: e.title,
        body: [lead ? `In ${lead} minutes` : 'Now', when, e.location].filter(Boolean).join(' · '),
        url: `#/calendar?d=${key}`,
        tag: `event-${e.id}-${key}`,
      })
    }

    // Bedtime wind-down
    if (prefs.bedtime) {
      const lead = Math.max(0, prefs.bedtimeLead ?? 0)
      add({
        at: dateAt(key, prefs.bedtime) - lead * 60_000,
        title: lead ? `Bedtime in ${lead} minutes` : 'Time for bed',
        body: `Wind down: screens off by ${formatTime(prefs.bedtime)}`,
        url: '#/health',
        tag: `bedtime-${key}`,
      })
    }
  }

  const horizon = toKey(addDays(now, days))
  const within = (key: string) => key >= today && key < horizon

  // Early reminders ("remind 2d"): a timed task that many minutes before; one without a
  // time at the morning time, that many whole days before (at least one).
  const windowEnd = dateAt(horizon, '00:00')
  for (const t of open) {
    if (!t.due || !t.remindBefore || t.remindBefore <= 0) continue
    const at = earlyAt(t.due, t.dueTime, t.remindBefore, morning)
    if (at >= windowEnd ||(t.snoozedUntil && toKey(new Date(at)) < t.snoozedUntil)) continue
    const list = t.listId ? listName.get(t.listId) : undefined
    add({
      at,
      title: t.title,
      body: [earlyText(t.due, t.dueTime, t.remindBefore, at), list].filter(Boolean).join(' · '),
      url: '#/tasks',
      tag: `task-early-${t.id}`,
    })
  }

  // Exams: a week before (morning), the evening before, and an hour before
  for (const x of exams) {
    if (x.date < today) continue
    const course = x.courseId ? courseName.get(x.courseId) : undefined
    const title = course && !x.title.includes(course) ? `${course} · ${x.title}` : x.title
    const where = [x.time && formatTime(x.time), x.room].filter(Boolean).join(' · ')
    const weekBefore = toKey(addDays(fromKey(x.date), -7))
    if (within(weekBefore)) add({ at: dateAt(weekBefore, morning), title: `Exam in a week: ${title}`, body: format(fromKey(x.date), 'EEEE d MMM'), url: '#/school?tab=exams', tag: `exam7-${x.id}` })
    const dayBefore = toKey(addDays(fromKey(x.date), -1))
    if (within(dayBefore)) add({ at: dateAt(dayBefore, '20:00'), title: `Exam tomorrow: ${title}`, body: where || 'Good luck!', url: '#/school?tab=exams', tag: `exam1-${x.id}` })
    if (x.time && within(x.date)) add({ at: dateAt(x.date, x.time) - 60 * 60_000, title: `Exam in 1 hour: ${title}`, body: where, url: '#/school?tab=exams', tag: `exam0-${x.id}` })
  }

  // Subscription renewals
  if (prefs.renewals) {
    for (const sub of data.subscriptions ?? []) {
      if (!sub.active) continue
      const next = nextRenewal(sub.next, sub.cycle, today, (sub as Subscription & { renewDay?: number }).renewDay)
      const n = Math.max(0, sub.remindDays)
      const day = toKey(addDays(fromKey(next), -n))
      if (!within(day)) continue
      add({
        at: dateAt(day, morning),
        title: `${sub.name} renews ${inDays(n)}`,
        body: `${money(sub.amount, sub.currency)} · ${format(fromKey(next), 'EEE d MMM')}`,
        url: '#/money?tab=subscriptions',
        tag: `renew-${sub.id}-${next}`,
      })
    }
  }

  // Expiring documents: N days before, and on the day
  if (prefs.expiries) {
    for (const x of data.expiries ?? []) {
      if (x.date < today) continue
      const n = Math.max(0, x.remindDays)
      for (const d of n ? [n, 0] : [0]) {
        const day = toKey(addDays(fromKey(x.date), -d))
        if (!within(day)) continue
        add({
          at: dateAt(day, morning),
          title: d ? `${x.name} expires ${inDays(d)}` : `${x.name} expires today`,
          body: d ? `On ${format(fromKey(x.date), 'd MMM yyyy')}. Time to renew.` : 'Renew it as soon as you can.',
          url: '#/life?tab=renewals',
          tag: `expiry-${x.id}-${d}`,
        })
      }
    }
  }

  // Bank link running out: 5 days and 1 day before
  // dayKeyOf: a bad date from the bank shouldn't stop every other reminder.
  const end = data.bankLink ? dayKeyOf(data.bankLink.until) : null
  if (prefs.expiries && data.bankLink && end) {
    for (const d of [5, 1]) {
      const day = toKey(addDays(fromKey(end), -d))
      if (!within(day)) continue
      add({
        at: dateAt(day, morning),
        title: `${data.bankLink.name} link ends ${inDays(d)}`,
        body: 'Link it again in Money → Import to keep spending syncing.',
        url: '#/money?tab=import',
        tag: `bank-link-${end}-${d}`,
      })
    }
  }

  // Birthdays: 3 days ahead (for a gift) and on the day
  if (prefs.birthdays) {
    for (const p of people) {
      for (let i = 0; i < days; i++) {
        const key = toKey(addDays(now, i))
        if (!isBirthday(p.birthday!, key)) continue
        const age = p.birthYear ? fromKey(key).getFullYear() - p.birthYear : 0
        add({
          at: dateAt(key, morning),
          title: `🎂 ${p.name}’s birthday today`,
          body: age > 0 ? `Turning ${age}. Send a message!` : 'Send a message!',
          url: '#/life?tab=people',
          tag: `bday-${p.id}-${key}`,
        })
        const ahead = toKey(addDays(fromKey(key), -3))
        if (ahead >= today && differenceInCalendarDays(fromKey(key), now) >= 3) {
          add({
            at: dateAt(ahead, morning),
            title: `${p.name}’s birthday is on ${format(fromKey(key), 'EEEE')}`,
            body: p.giftIdeas ? `Gift ideas: ${p.giftIdeas.slice(0, 120)}` : 'Time to sort a gift?',
            url: '#/life?tab=people',
            tag: `bday3-${p.id}-${key}`,
          })
        }
      }
    }
  }

  return out.sort((a, b) => a.at - b.at)
}

/** A reminder at each of the five prayers (worked out on this device, for this device). */
export function buildPrayerSchedule(s: PrayerSettings, now: Date = new Date(), days: number = REMINDER_DAYS): Reminder[] {
  const out: Reminder[] = []
  const after = now.getTime() - KEEP_PAST_MS
  for (let i = 0; i < days; i++) {
    const day = addDays(now, i)
    const times = prayerTimesFor(s, day)
    if (!times) return []
    // Ramadan: a reminder to finish suhoor before Fajr.
    const fajr = times.find((p) => p.key === 'fajr')
    if (fajr && hijriMonth(day) === 9 && fajr.time.getTime() - SUHOOR_LEAD * 60_000 > after) {
      out.push({
        at: fajr.time.getTime() - SUHOOR_LEAD * 60_000,
        title: 'Suhoor',
        body: `Fajr at ${formatClock(fajr.time)}: ${SUHOOR_LEAD} minutes to eat and drink.`,
        url: '#/prayer?tab=fasting',
        tag: `suhoor-${toKey(day)}`,
      })
    }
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
