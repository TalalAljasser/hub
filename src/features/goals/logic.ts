import { addDays, differenceInCalendarDays } from 'date-fns'
import { formatDateFns, formatNumber as formatIn, t, tn } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import { normalizeDigits } from '../../lib/digits'
import type { Goal, Habit, HabitLog, Task, TaskList } from '../../types'

/** Everything a goal's progress can come from. */
export interface GoalData {
  tasks: Task[]
  lists: TaskList[]
  habits: Habit[]
  habitLogs: HabitLog[]
}

export interface GoalProgress {
  /** 0 to 1 */
  value: number
  /** e.g. "3 of 8 tasks done", "62% of days · last 30 days", "45 of 100 km" */
  label: string
  /** Nothing linked or set yet. */
  empty: boolean
}

/** Habit goals look at the last 30 days (fewer for a new goal, but at least a week). */
export const HABIT_WINDOW = 30

/** Projects and lists that count towards a goal (linked from either side). */
export function linkedLists(goal: Pick<Goal, 'id' | 'listIds'>, lists: TaskList[]): TaskList[] {
  return lists.filter((l) => l.goalId === goal.id || goal.listIds?.includes(l.id))
}

/** Tasks that count towards a goal: linked directly or in a linked project; not steps or repeating ones. */
export function linkedTasks(goal: Pick<Goal, 'id' | 'listIds'>, tasks: Task[], lists: TaskList[]): Task[] {
  const listIds = new Set(linkedLists(goal, lists).map((l) => l.id))
  return tasks.filter((x) => !x.parentId && !x.repeat && (x.goalId === goal.id || (!!x.listId && listIds.has(x.listId))))
}

/** How many days a habit goal looks back over today. */
export function habitWindow(createdAt: number, today: string): number {
  const age = differenceInCalendarDays(fromKey(today), new Date(createdAt)) + 1
  return Math.min(HABIT_WINDOW, Math.max(7, Number.isFinite(age) ? age : HABIT_WINDOW))
}

/** Days in the last `days` (up to today) on which a habit hit its target. */
export function habitMetDays(habit: Pick<Habit, 'id' | 'target'>, logs: HabitLog[], today: string, days: number): number {
  const from = toKey(addDays(fromKey(today), -(days - 1)))
  const target = Math.max(1, habit.target)
  return logs.filter((l) => l.habitId === habit.id && l.date >= from && l.date <= today && l.count >= target).length
}

/** 1234.5 -> "1,234.5" */
export function formatNumber(n: number): string {
  return formatIn(n, { maximumFractionDigits: 2 })
}

/** How far along a goal is. */
export function goalProgress(goal: Goal, data: GoalData, today: string): GoalProgress {
  if (goal.done) return { value: 1, label: t('Achieved'), empty: false }
  if (goal.measure === 'number') {
    const start = goal.start ?? 0
    const target = goal.goal
    const current = goal.current ?? start
    if (target === undefined || !Number.isFinite(target)) return { value: 0, label: t('Set a target number'), empty: true }
    const span = target - start
    const value = span === 0 ? (current === target ? 1 : 0) : (current - start) / span
    const nums = { current: formatNumber(current), target: formatNumber(target) }
    return { value: clamp(value), label: goal.unit ? t('{current} of {target} {unit}', { ...nums, unit: goal.unit }) : t('{current} of {target}', nums), empty: false }
  }
  if (goal.measure === 'habit') {
    // An archived habit can't be ticked any more, so it would only hold the goal back.
    const habits = data.habits.filter((h) => !h.archived && goal.habitIds?.includes(h.id))
    if (!habits.length) return { value: 0, label: t('Link a habit to track this'), empty: true }
    const days = habitWindow(goal.createdAt, today)
    const rate = habits.reduce((sum, h) => sum + habitMetDays(h, data.habitLogs, today, days) / days, 0) / habits.length
    const percent = formatIn(rate, { style: 'percent', maximumFractionDigits: 0 })
    return { value: clamp(rate), label: tn(days, '{percent} of days · last {n} day', '{percent} of days · last {n} days', { percent }), empty: false }
  }
  const tasks = linkedTasks(goal, data.tasks, data.lists)
  if (!tasks.length) return { value: 0, label: t('Link tasks or projects to track this'), empty: true }
  const done = tasks.filter((x) => x.done).length
  return { value: done / tasks.length, label: tn(tasks.length, '{done} of {n} task done', '{done} of {n} tasks done', { done }), empty: false }
}

function clamp(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0
}

/** "By 1 Mar 2027 · 3 months left", "By Fri 18 Dec · 9 days left", "Target was 1 Dec" */
export function targetLabel(target: string, today: string): string {
  const d = fromKey(target)
  const n = differenceInCalendarDays(d, fromKey(today))
  if (Number.isNaN(n)) return ''
  const sameYear = target.slice(0, 4) === today.slice(0, 4)
  const date = formatDateFns(d, sameYear ? 'EEE d MMM' : 'd MMM yyyy')
  if (n < 0) return t('Target was {date}', { date })
  if (n === 0) return t('By today')
  if (n === 1) return t('By tomorrow')
  if (n < 60) return tn(n, 'By {date} · {n} day left', 'By {date} · {n} days left', { date })
  if (n < 730) return tn(Math.round(n / 30.44), 'By {date} · {n} month left', 'By {date} · {n} months left', { date })
  return tn(Math.round(n / 365.25), 'By {date} · {n} year left', 'By {date} · {n} years left', { date })
}

/** Goals in order: open ones by their order, then achieved ones (newest first). */
export function sortGoals(goals: Goal[]): Goal[] {
  const open = goals.filter((g) => !g.done).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
  const done = goals.filter((g) => g.done).sort((a, b) => b.updatedAt - a.updatedAt)
  return [...open, ...done]
}

/** A number typed into a field ("1,250.5" or "1250,5"); null if it isn't one. */
export function readNumber(text: string): number | null {
  const s = normalizeDigits(text).trim().replace(/\s/g, '')
  if (!s) return null
  const norm = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.')
  const n = Number(norm)
  return Number.isFinite(n) ? n : null
}
