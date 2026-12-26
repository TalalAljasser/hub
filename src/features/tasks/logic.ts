import { addDays, differenceInCalendarDays, getDay } from 'date-fns'
import { formatDateFns, t, tn } from '../../i18n'
import { dayKeyOf, fromKey, repeatDayOf, rollForward, toKey } from '../../lib/dates'
import type { Task, TaskList } from '../../types'

/* ---------- Today, snoozing and overdue ---------- */

/*
 * How snoozing works (Task.snoozedUntil):
 * - A snoozed task stays out of Today until that day, then comes back.
 * - An ordinary dated task also has its due date moved forward to that day (its time is
 *   kept), so the hub, the app badge and reminders follow without knowing about snoozing.
 * - Repeating tasks and tasks from a calendar link (e.g. Moodle deadlines) keep their date,
 *   so the repeat pattern and the real deadline stay true. They're only hidden until the
 *   snooze day, and when they come back they aren't shown as overdue.
 * - Undated tasks can be snoozed too: they show in Upcoming on that day, then in Today
 *   until they're done.
 */

type Dated = Pick<Task, 'due' | 'snoozedUntil'>

/** The day a task belongs to in Today and Upcoming: its due date, or its snooze day if that's later. */
export function showDay(t: Dated): string | undefined {
  if (t.snoozedUntil && (!t.due || t.snoozedUntil > t.due)) return t.snoozedUntil
  return t.due
}

/** An open, top-level task that belongs in Today (due today or earlier, and not snoozed past today). */
export function inToday(t: Task, today: string): boolean {
  if (t.done || t.parentId) return false
  const day = showDay(t)
  return !!day && day <= today
}

/** Past its due date, and not snoozed past it on purpose. */
export function isLate(t: Task, today: string): boolean {
  return !t.done && !!t.due && t.due < today && showDay(t) === t.due
}

/** Hidden until a later day. */
export function isSnoozed(t: Pick<Task, 'snoozedUntil'>, today: string): boolean {
  return !!t.snoozedUntil && t.snoozedUntil > today
}

/**
 * The date a snooze moved this task from. Only while its date is still the one the snooze
 * set: once it's been changed (here or on another device), the old one is out of date.
 */
function movedFrom(t: Pick<Task, 'due' | 'snoozedUntil' | 'snoozedFrom'>): string | undefined {
  return t.snoozedUntil && t.due === t.snoozedUntil ? t.snoozedFrom : undefined
}

/** What snoozing `t` until `day` changes (see the note at the top). */
export function snoozePatch(t: Task, day: string): Partial<Task> {
  const patch: Partial<Task> = { snoozedUntil: day }
  if (t.due && t.due < day && !t.repeat && !t.feedId) {
    patch.due = day
    // Snoozed again: unsnoozing still goes back to the first date.
    patch.snoozedFrom = movedFrom(t) ?? t.due
  }
  return patch
}

/** What unsnoozing changes: a date the snooze moved goes back. */
export function unsnoozePatch(t: Pick<Task, 'due' | 'snoozedUntil' | 'snoozedFrom'>): Partial<Task> {
  const from = movedFrom(t)
  return { snoozedUntil: undefined, snoozedFrom: undefined, ...(from ? { due: from } : {}) }
}

/** A picked snooze day has to be after this: today, and a date that stays where it is. */
export function snoozeFloor(t: Pick<Task, 'due'>, today: string): string {
  return t.due && t.due > today ? t.due : today
}

/**
 * What planning `t` for `time` today changes, or null when its date isn't ours to move: a
 * later deadline, a repeat that's behind (it would shift the pattern) and calendar links.
 */
export function planPatch(t: Pick<Task, 'due' | 'repeat' | 'feedId'>, today: string, time: string): Partial<Task> | null {
  if (t.feedId) return null
  if (t.due === today) return { dueTime: time }
  if (t.repeat || (t.due && t.due > today)) return null
  return { due: today, dueTime: time }
}

/** What snoozing does to this task, in a line. */
export function snoozeNote(task: Pick<Task, 'due' | 'repeat' | 'feedId'>): string {
  if (!task.due) return t('It comes back to Today on that day.')
  if (task.repeat) return t('It keeps its repeat days and stays out of Today until then.')
  if (task.feedId) return t('Its deadline stays the same; it stays out of Today until then.')
  return t('Its date moves to that day.')
}

/** "Snooze" on a swipe: the day after today, or after the day it's already on. */
export function laterDay(t: Dated, today: string): string {
  const day = showDay(t)
  const from = day && day > today ? day : today
  return toKey(addDays(fromKey(from), 1))
}

/** Countries whose weekend is Friday and Saturday (elsewhere it's Saturday and Sunday). */
const FRI_SAT = new Set(['SA', 'KW', 'QA', 'BH', 'OM', 'JO', 'EG', 'IQ', 'YE', 'DZ', 'LY', 'SY', 'SD', 'IL', 'BD'])

/** First day of the weekend (0 = Sunday … 6 = Saturday) for an ISO country code ('' = unknown). */
export function weekendStart(country: string): 5 | 6 {
  return FRI_SAT.has(country.toUpperCase()) ? 5 : 6
}

export interface SnoozeChoice {
  id: 'tomorrow' | 'weekend' | 'nextweek'
  label: string
  day: string
  /** e.g. "Sat 12 Dec" */
  when: string
}

/**
 * Quick snooze choices: tomorrow, the weekend and the start of next week, in the
 * person's own weekend. Only days later than where the task already is.
 */
export function snoozeChoices(task: Dated, now: Date, country: string): SnoozeChoice[] {
  const today = toKey(now)
  const dow = getDay(now)
  const ws = weekendStart(country)
  const daysTo = (target: number) => {
    const n = (target - dow + 7) % 7
    return n === 0 ? 7 : n
  }
  // During the weekend, the next one.
  const inWeekend = dow === ws || dow === (ws + 1) % 7
  const weekend = addDays(now, daysTo(ws))
  const nextWeek = addDays(now, daysTo((ws + 2) % 7))
  const raw: [SnoozeChoice['id'], string, Date][] = [
    ['tomorrow', t('Tomorrow'), addDays(now, 1)],
    ['weekend', inWeekend ? t('Next weekend') : t('This weekend'), weekend],
    ['nextweek', t('Next week'), nextWeek],
  ]
  const after = showDay(task)
  const floor = after && after > today ? after : today
  const seen = new Set<string>()
  const out: SnoozeChoice[] = []
  for (const [id, label, d] of raw) {
    const day = toKey(d)
    if (day <= floor || seen.has(day)) continue
    seen.add(day)
    out.push({ id, label, day, when: formatDateFns(d, 'EEE d MMM') })
  }
  return out.sort((a, b) => a.day.localeCompare(b.day))
}

/**
 * Where ticking off a repeating task moves it: its next date, keeping a monthly or yearly
 * repeat on its day of the month (older tasks without repeatDay keep the day they're on).
 */
export function nextRepeat(t: Pick<Task, 'due' | 'repeat' | 'repeatDay'>, now: Date): { due: string; repeatDay?: number } {
  const day = repeatDayOf(t)
  const due = rollForward(t.due, t.repeat ?? 'daily', now, day)
  return day ? { due, repeatDay: day } : { due }
}

/** Open tasks for the Today view in low-energy mode: easy ones first, hard ones last. */
export function byEnergy(tasks: Task[]): { easy: Task[]; other: Task[]; hard: Task[] } {
  return {
    easy: tasks.filter((t) => t.energy === 'low'),
    other: tasks.filter((t) => !t.energy),
    hard: tasks.filter((t) => t.energy === 'high'),
  }
}

/** Whoop recovery (0-100) when it's today's and in the red (under 34); otherwise null. */
export function lowRecovery(recovery: { score: number; date: string } | undefined, today: string): number | null {
  if (!recovery || !Number.isFinite(recovery.score)) return null
  if (dayKeyOf(recovery.date) !== today) return null
  return Math.round(recovery.score) < 34 ? Math.round(recovery.score) : null
}

/* ---------- Steps (sub-tasks) ---------- */

/** Steps in their order. */
export function sortSteps(steps: Task[]): Task[] {
  return [...steps].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt - b.createdAt)
}

/** Done / total steps for each parent that has any. */
export function stepCounts(tasks: Task[]): Map<string, { done: number; total: number }> {
  const out = new Map<string, { done: number; total: number }>()
  for (const t of tasks) {
    if (!t.parentId) continue
    const c = out.get(t.parentId) ?? { done: 0, total: 0 }
    c.total++
    if (t.done) c.done++
    out.set(t.parentId, c)
  }
  return out
}

/** The ids in a new order with `id` moved one place up (-1) or down (1). */
export function moveInList(ids: string[], id: string, dir: -1 | 1): string[] {
  const i = ids.indexOf(id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= ids.length) return ids
  const next = [...ids]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

/* ---------- Projects ---------- */

export function isProject(l: Pick<TaskList, 'kind'>): boolean {
  return l.kind === 'project'
}

/** How far along a project is: its tasks (not steps or repeating ones) that are done. */
export function projectProgress(tasks: Task[], listId: string): { done: number; total: number; value: number } {
  const mine = tasks.filter((t) => t.listId === listId && !t.parentId && !t.repeat)
  const done = mine.filter((t) => t.done).length
  return { done, total: mine.length, value: mine.length ? done / mine.length : 0 }
}

/** "Due in 5 days", "Due today", "3 days late" for a project's due date. */
export function dueLabel(due: string, today: string): string {
  const n = differenceInCalendarDays(fromKey(due), fromKey(today))
  if (Number.isNaN(n)) return ''
  if (n === 0) return t('Due today')
  if (n === 1) return t('Due tomorrow')
  if (n > 1) return n < 60 ? tn(n, 'Due in {n} day', 'Due in {n} days') : t('Due {date}', { date: formatDateFns(fromKey(due), 'd MMM yyyy') })
  return tn(-n, '{n} day late', '{n} days late')
}

/** owner/repo from a GitHub repository link; null for anything else. */
export function parseGitHubRepo(url: string): { owner: string; repo: string } | null {
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})(?:[/?#].*)?$/i.exec(url.trim())
  if (!m) return null
  const repo = m[2].replace(/\.git$/i, '')
  const reserved = ['orgs', 'settings', 'marketplace', 'topics', 'collections', 'sponsors', 'features', 'about', 'pricing']
  if (!repo || reserved.includes(m[1].toLowerCase())) return null
  return { owner: m[1], repo }
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", "5 months ago", "2 years ago" */
export function timeAgo(iso: string, now: Date): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const days = differenceInCalendarDays(now, d)
  if (days <= 0) return t('today')
  if (days === 1) return t('yesterday')
  if (days < 14) return tn(days, '{n} day ago', '{n} days ago')
  if (days < 60) return tn(Math.round(days / 7), '{n} week ago', '{n} weeks ago')
  if (days < 730) return tn(Math.round(days / 30.44), '{n} month ago', '{n} months ago')
  return tn(Math.round(days / 365.25), '{n} year ago', '{n} years ago')
}

/** A link someone typed without https:// still opens. Only web links are allowed. */
export function cleanUrl(url: string): string | null {
  const s = url.trim()
  if (!s) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`
  try {
    const u = new URL(withScheme)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null
  } catch {
    return null
  }
}

/* ---------- Board ---------- */

export type Column = 'todo' | 'doing' | 'done'

/** Which board column a top-level task is in; done ones only show on the day they were finished. */
export function columnOf(t: Task, today: string): Column | null {
  if (t.parentId) return null
  if (t.done) return t.completedAt && toKey(new Date(t.completedAt)) === today ? 'done' : null
  return t.status === 'doing' ? 'doing' : 'todo'
}

/* ---------- Early reminders ---------- */

/** 1 hour, 1 day, 2 days and 1 week before. The label is read when shown, so it's in the app's language. */
export const REMIND_OPTIONS: { value: number; label: string }[] = [60, 1440, 2880, 10080].map((value) => ({
  value,
  get label() {
    return remindLabel(value)
  },
}))

/** 60 -> "1 hour before", 2880 -> "2 days before", 90 -> "90 minutes before" */
export function remindLabel(minutes: number): string {
  if (minutes % 10080 === 0) return tn(minutes / 10080, '{n} week before', '{n} weeks before')
  if (minutes % 1440 === 0) return tn(minutes / 1440, '{n} day before', '{n} days before')
  if (minutes % 60 === 0) return tn(minutes / 60, '{n} hour before', '{n} hours before')
  return tn(minutes, '{n} minute before', '{n} minutes before')
}
