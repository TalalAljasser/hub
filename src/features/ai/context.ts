import { addDays, differenceInCalendarDays, format, getDay, getDaysInMonth } from 'date-fns'
import { dayKeyOf, eventsOn, fromKey, toKey } from '../../lib/dates'
import type { WhoopSummary } from '../../lib/whoop'
import type { Weather } from '../../lib/weather'
import { describe } from '../../lib/weather'
import {
  REPEAT_LABELS,
  type CalEvent,
  type Course,
  type Exam,
  type Expense,
  type Goal,
  type Habit,
  type HabitLog,
  type JournalEntry,
  type Person,
  type Task,
  type TaskList,
} from '../../types'
import { countMap, countsFor, isMet, streak } from '../health/habits'
import { upcomingBirthdays } from '../life/logic'
import { summarize } from '../money/calc'
import { isLate } from '../tasks/logic'
import { formatMoney } from '../money/format'

/**
 * Compact, readable summaries of the user's data for Claude: short lines grouped in
 * sections, capped so a prompt stays small. Summarise, don't dump.
 */

export interface Section {
  title: string
  lines: string[]
}

/** Sections as text; empty sections are left out. */
export function renderSections(sections: Section[]): string {
  return sections
    .filter((s) => s.lines.length > 0)
    .map((s) => `## ${s.title}\n${s.lines.map((l) => `- ${l}`).join('\n')}`)
    .join('\n\n')
}

/** One line of text, trimmed to `max` characters. */
export function clip(text: string | undefined, max: number): string {
  const one = (text ?? '').replace(/\s+/g, ' ').trim()
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one
}

/** "Wed 9 Dec" */
export function dayLabel(key: string): string {
  const d = fromKey(key)
  return Number.isNaN(d.getTime()) ? key : format(d, 'EEE d MMM')
}

/** "Wed 9 Dec 2026" with the date key, so Claude can work with both. */
export function dayFull(key: string): string {
  const d = fromKey(key)
  return Number.isNaN(d.getTime()) ? key : `${format(d, 'EEE')} ${key}`
}

function times(e: Pick<CalEvent, 'start' | 'end'>): string {
  if (!e.start) return 'all day'
  return e.end ? `${e.start}–${e.end}` : e.start
}

/* ---------- Events ---------- */

export function eventLine(e: CalEvent, key?: string): string {
  const parts = [`${key ? `${dayFull(key)} ` : ''}${times(e)}`, clip(e.title, 80) + (e.courseId ? ' (class)' : '')]
  if (e.location) parts.push(`at ${clip(e.location, 40)}`)
  return parts.join(' · ')
}

/** Events on one day (repeating ones and classes included), in time order. */
export function dayEvents(events: CalEvent[], key: string, cap = 20): string[] {
  return eventsOn(events, key)
    .slice(0, cap)
    .map((e) => eventLine(e))
}

/** One-off (non-repeating) events from `from` for `days` days. */
export function oneOffEvents(events: CalEvent[], from: string, days: number, cap = 40): string[] {
  const end = toKey(addDays(fromKey(from), days))
  return events
    .filter((e) => !e.repeat && e.date >= from && e.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? '').localeCompare(b.start ?? ''))
    .slice(0, cap)
    .map((e) => eventLine(e, e.date))
}

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** Repeating events (weekly classes and the like) still running, each once with its rule. */
export function repeatingEvents(events: CalEvent[], today: string, cap = 30): string[] {
  return events
    .filter((e) => e.repeat && (!e.repeatUntil || e.repeatUntil >= today))
    .sort((a, b) => getDay(fromKey(a.date)) - getDay(fromKey(b.date)) || (a.start ?? '').localeCompare(b.start ?? ''))
    .slice(0, cap)
    .map((e) => {
      const rule = e.repeat === 'weekly' ? `Every ${WEEKDAY[getDay(fromKey(e.date))]}` : REPEAT_LABELS[e.repeat!]
      const parts = [`${rule} ${times(e)}`, clip(e.title, 70) + (e.courseId ? ' (class)' : '')]
      if (e.location) parts.push(`at ${clip(e.location, 40)}`)
      if (e.date > today) parts.push(`from ${e.date}`)
      if (e.repeatUntil) parts.push(`until ${e.repeatUntil}`)
      return parts.join(' · ')
    })
}

/* ---------- Tasks ---------- */

const PRIORITY_WORD = ['', 'low priority', 'medium priority', 'high priority']

/** Short refs (t1, t2…) for tasks, so Claude can point at one without long ids. */
export interface Refs {
  /** ref -> task id */
  ids: Record<string, string>
  /** task id -> ref */
  refOf: Record<string, string>
}

export function makeRefs(tasks: Pick<Task, 'id'>[], prefix = 't'): Refs {
  const ids: Record<string, string> = {}
  const refOf: Record<string, string> = {}
  tasks.forEach((t, i) => {
    const ref = `${prefix}${i + 1}`
    ids[ref] = t.id
    refOf[t.id] = ref
  })
  return { ids, refOf }
}

export function taskLine(t: Task, lists: Pick<TaskList, 'id' | 'name'>[], today: string, ref?: string): string {
  const parts = [`${ref ? `[${ref}] ` : ''}${clip(t.title, 90)}`]
  if (t.due) {
    const late = isLate(t, today) ? ' (overdue)' : t.due === today ? ' (today)' : ''
    parts.push(`due ${dayFull(t.due)}${t.dueTime ? ` ${t.dueTime}` : ''}${late}`)
  }
  if (t.priority) parts.push(PRIORITY_WORD[t.priority])
  const list = t.listId && lists.find((l) => l.id === t.listId)
  if (list) parts.push(`list ${clip(list.name, 30)}`)
  if (t.energy) parts.push(`${t.energy} energy`)
  if (t.repeat) parts.push(REPEAT_LABELS[t.repeat].toLowerCase())
  if (t.status === 'doing') parts.push('in progress')
  if (t.snoozedUntil && t.snoozedUntil > today) parts.push(`snoozed until ${t.snoozedUntil}`)
  return parts.join(' · ')
}

/**
 * The open tasks worth mentioning: overdue and due within `horizon` days first (by date,
 * then priority), then undated ones by priority. Sub-tasks are left out.
 */
export function pickTasks(tasks: Task[], today: string, horizon: number, limit: number): Task[] {
  const end = toKey(addDays(fromKey(today), horizon))
  const open = tasks.filter((t) => !t.done && !t.parentId)
  const dated = open
    .filter((t) => t.due && t.due <= end)
    .sort((a, b) => a.due!.localeCompare(b.due!) || (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99') || b.priority - a.priority)
  const undated = open.filter((t) => !t.due).sort((a, b) => b.priority - a.priority || b.createdAt - a.createdAt)
  return [...dated, ...undated].slice(0, limit)
}

/* ---------- School ---------- */

export function examLine(x: Exam, courses: Pick<Course, 'id' | 'name' | 'code'>[], today: string): string {
  const course = x.courseId ? courses.find((c) => c.id === x.courseId) : undefined
  const days = differenceInCalendarDays(fromKey(x.date), fromKey(today))
  const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`
  const parts = [`${dayFull(x.date)}${x.time ? ` ${x.time}` : ''} (${when})`, clip(x.title, 60)]
  if (course) parts.push(clip(course.code ? `${course.code} ${course.name}` : course.name, 50))
  if (x.room) parts.push(`room ${clip(x.room, 20)}`)
  return parts.join(' · ')
}

export function upcomingExams(exams: Exam[], courses: Pick<Course, 'id' | 'name' | 'code'>[], today: string, days: number, cap = 10): string[] {
  const end = toKey(addDays(fromKey(today), days))
  return exams
    .filter((x) => x.date >= today && x.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''))
    .slice(0, cap)
    .map((x) => examLine(x, courses, today))
}

/* ---------- Habits ---------- */

/** Each active habit: today, its streak and how many of the last 7 days were met. */
export function habitLines(habits: Habit[], logs: HabitLog[], today: string, cap = 15): string[] {
  const map = countMap(logs)
  return habits
    .filter((h) => !h.archived)
    .sort((a, b) => a.order - b.order)
    .slice(0, cap)
    .map((h) => {
      const on = countsFor(map, h.id)
      let met = 0
      for (let i = 0; i < 7; i++) if (isMet(on(toKey(addDays(fromKey(today), -i))), h.target)) met++
      const unit = h.target > 1 ? ` (${h.target}${h.unit ? ` ${h.unit}` : ''} a day)` : ''
      return `${clip(h.name, 40)}${unit}: today ${on(today)}/${Math.max(1, h.target)} · streak ${streak(on, h.target, today)} days · met ${met} of the last 7 days`
    })
}

/* ---------- Journal ---------- */

const MOOD_WORD = ['', 'awful', 'bad', 'okay', 'good', 'great']

/** Moods over the last `days` days (average and each day), with the first words of the latest few entries. */
export function moodLines(entries: JournalEntry[], today: string, days = 30, withText = 5): string[] {
  const from = toKey(addDays(fromKey(today), -days + 1))
  const recent = entries.filter((e) => e.date >= from && e.date <= today).sort((a, b) => b.date.localeCompare(a.date))
  if (!recent.length) return []
  const moods = recent.filter((e) => e.mood)
  const out: string[] = []
  if (moods.length) {
    const avg = moods.reduce((n, e) => n + e.mood!, 0) / moods.length
    out.push(`Average mood ${avg.toFixed(1)} out of 5 over ${moods.length} days with a mood (1 awful … 5 great)`)
  }
  out.push(`${recent.length} journal entries in the last ${days} days`)
  recent.slice(0, 14).forEach((e, i) => {
    const mood = e.mood ? `mood ${e.mood} (${MOOD_WORD[e.mood]})` : 'no mood'
    const text = i < withText && e.text.trim() ? ` · “${clip(e.text, 70)}”` : ''
    out.push(`${dayLabel(e.date)}: ${mood}${text}`)
  })
  return out
}

/* ---------- People ---------- */

export function birthdayLines(people: Person[], today: string, days: number, cap = 8): string[] {
  return upcomingBirthdays(people, today)
    .filter((b) => b.next.days <= days)
    .slice(0, cap)
    .map(({ person, next }) => {
      const when = next.days === 0 ? 'today' : next.days === 1 ? 'tomorrow' : `in ${next.days} days`
      return `${clip(person.name, 40)}: ${dayLabel(next.date)} (${when})${next.turning ? `, turns ${next.turning}` : ''}`
    })
}

/* ---------- Whoop and weather ---------- */

/** Whoop's latest numbers, only when they're from today or yesterday. */
export function whoopLines(w: WhoopSummary | undefined, today: string): string[] {
  if (!w?.connected) return []
  const yesterday = toKey(addDays(fromKey(today), -1))
  const fresh = (iso?: string) => {
    const k = dayKeyOf(iso)
    return k === today || k === yesterday
  }
  const out: string[] = []
  if (w.recovery && fresh(w.recovery.date)) {
    const r = w.recovery
    const band = r.score >= 67 ? 'green' : r.score >= 34 ? 'yellow' : 'red'
    out.push(`Recovery ${Math.round(r.score)}% (${band}) · HRV ${Math.round(r.hrv)} ms · resting HR ${Math.round(r.rhr)}`)
  }
  if (w.sleep && fresh(w.sleep.date)) {
    const s = w.sleep
    const h = Math.floor(s.hours)
    const m = Math.round((s.hours - h) * 60)
    out.push(`Slept ${h}h ${m}m${s.performance ? ` · sleep performance ${Math.round(s.performance)}%` : ''}${s.needHours ? ` · needed ${s.needHours.toFixed(1)}h` : ''}`)
  }
  if (w.strain && fresh(w.strain.date)) out.push(`Strain so far ${w.strain.score.toFixed(1)}`)
  return out
}

export function weatherLines(w: Weather | undefined, maxAgeMs = 6 * 3_600_000, now = Date.now()): string[] {
  if (!w || !w.fetchedAt || now - w.fetchedAt > maxAgeMs) return []
  return [`Now ${w.temp}°C, ${describe(w.code).toLowerCase()} · today ${w.low}–${w.high}°C · ${w.rain}% chance of rain`]
}

/* ---------- Money ---------- */

export interface MoneyView {
  currency: string
  /** category -> monthly budget; '' = overall */
  budgets: Record<string, number>
}

/** This month so far against the budget (by category when `detail`), and last month for comparison. */
export function moneyLines(cur: Expense[], prev: Expense[], prefs: MoneyView, month: string, today: string, detail = true): string[] {
  if (!cur.length && !prev.length) return []
  const c = summarize(cur, prefs.currency)
  const p = summarize(prev, prefs.currency)
  const fmt = (n: number) => formatMoney(n, prefs.currency, { whole: Math.abs(n) >= 100 })
  const budget = (cat: string) => prefs.budgets[cat] || 0
  const first = fromKey(`${month}-01`)
  const daysIn = getDaysInMonth(first)
  const day = Math.min(Number(today.slice(8, 10)) || 1, daysIn)
  const out: string[] = []
  let head = `This month (${format(first, 'MMMM yyyy')}, day ${day} of ${daysIn}): spent ${fmt(c.spent)}`
  if (budget('')) head += ` of a ${fmt(budget(''))} monthly budget (${Math.round((c.spent / budget('')) * 100)}% used)`
  if (c.income) head += ` · money in ${fmt(c.income)}`
  out.push(head)
  if (detail && c.byCategory.length) {
    const cats = c.byCategory.slice(0, 10).map((x) => `${x.category} ${fmt(x.amount)}${budget(x.category) ? ` (budget ${fmt(budget(x.category))})` : ''}`)
    out.push(`By category this month: ${cats.join(', ')}`)
  }
  const over = c.byCategory.filter((x) => budget(x.category) && x.amount > budget(x.category))
  if (!detail && over.length) out.push(`Over budget: ${over.map((x) => `${x.category} ${fmt(x.amount)} of ${fmt(budget(x.category))}`).join(', ')}`)
  if (prev.length) {
    let last = `Last month: spent ${fmt(p.spent)}`
    if (detail && p.byCategory.length) last += `; by category ${p.byCategory.slice(0, 10).map((x) => `${x.category} ${fmt(x.amount)}`).join(', ')}`
    out.push(last)
  }
  for (const o of c.others.slice(0, 3)) out.push(`Also this month in ${o.currency}: ${formatMoney(o.spent, o.currency)} spent`)
  return out
}

/** What was spent in a set of expenses, with the biggest categories. */
export function spendLine(expenses: Expense[], currency: string): string {
  const s = summarize(expenses, currency)
  const fmt = (n: number) => formatMoney(n, currency, { whole: Math.abs(n) >= 100 })
  if (!s.spent) return `Spent nothing in ${currency}`
  const cats = s.byCategory.slice(0, 5).map((x) => `${x.category} ${fmt(x.amount)}`)
  return `Spent ${fmt(s.spent)}: ${cats.join(', ')}`
}

/* ---------- Goals ---------- */

export function goalLines(goals: Goal[], tasks: Pick<Task, 'goalId' | 'listId' | 'done'>[], habits: Pick<Habit, 'id' | 'name'>[], cap = 10): string[] {
  return goals
    .filter((g) => !g.done)
    .sort((a, b) => a.order - b.order)
    .slice(0, cap)
    .map((g) => {
      let progress = ''
      if (g.measure === 'number' && typeof g.goal === 'number') progress = `${g.current ?? 0} of ${g.goal}${g.unit ? ` ${g.unit}` : ''}`
      if (g.measure === 'tasks') {
        const mine = tasks.filter((t) => t.goalId === g.id || (!!t.listId && !!g.listIds?.includes(t.listId)))
        progress = `${mine.filter((t) => t.done).length} of ${mine.length} tasks done`
      }
      if (g.measure === 'habit') {
        const names = habits.filter((h) => g.habitIds?.includes(h.id)).map((h) => h.name)
        if (names.length) progress = `habits: ${names.join(', ')}`
      }
      return [clip(g.title, 60), progress, g.target ? `by ${g.target}` : ''].filter(Boolean).join(' · ')
    })
}
