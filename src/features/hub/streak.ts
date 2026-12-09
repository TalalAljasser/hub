import { addDays, startOfWeek, subDays } from 'date-fns'
import { fromKey, toKey } from '../../lib/dates'
import { privateId } from '../../lib/privateId'
import type { Task } from '../../types'
import { todaysTasks } from './now'

/**
 * The hub's streak: days in a row you cleared today's tasks. Each day the app is open
 * it notes how the day stands: 'cleared' (everything due done, and something ticked
 * off), 'free' (nothing was due: it keeps the streak going without adding to it), or
 * nothing at all (tasks still open). Past days stay as they were last seen.
 */

export type DayMark = 'cleared' | 'free'

export interface StreakPrefs {
  /** yyyy-MM-dd -> mark */
  days: Record<string, DayMark>
}

export const DEFAULT_STREAK: StreakPrefs = { days: {} }

/**
 * How today stands right now. (No clock: a tick made a moment ago must count even
 * though the hub's clock only moves every few seconds.)
 */
export function markForToday(tasks: Task[], today: string): DayMark | null {
  const open = todaysTasks(
    tasks.filter((t) => !t.done),
    today,
  )
  if (open.length > 0) return null
  const start = fromKey(today).getTime()
  const end = addDays(fromKey(today), 1).getTime()
  const ticked = tasks.some((t) => !t.parentId && t.completedAt && t.completedAt >= start && t.completedAt < end)
  return ticked ? 'cleared' : 'free'
}

/** Days in a row cleared (free days bridge the gap but don't count). Today counts once it's cleared. */
export function taskStreak(days: Record<string, DayMark>, today: string): number {
  let n = days[today] === 'cleared' ? 1 : 0
  let day = toKey(subDays(fromKey(today), 1))
  for (let i = 0; i < 3660; i++) {
    const m = days[day]
    if (!m) break
    if (m === 'cleared') n++
    day = toKey(subDays(fromKey(day), 1))
  }
  return n
}

/** Sets (or clears) today's mark and keeps about a year of days. */
export function withMark(days: Record<string, DayMark>, today: string, mark: DayMark | null): Record<string, DayMark> {
  const next: Record<string, DayMark> = {}
  const oldest = toKey(subDays(fromKey(today), 400))
  for (const [k, v] of Object.entries(days)) if (k >= oldest && k !== today) next[k] = v
  if (mark) next[today] = mark
  return next
}

/**
 * Which week (its Monday) to review now: on Sunday, and on Monday morning for anyone
 * who didn't get to it, it's the week that's ending. Otherwise null.
 */
export function reviewWeek(now: Date): string | null {
  const day = now.getDay()
  if (day === 0) return toKey(startOfWeek(now, { weekStartsOn: 1 }))
  if (day === 1 && now.getHours() < 12) return toKey(startOfWeek(subDays(now, 1), { weekStartsOn: 1 }))
  return null
}

/** The week's saved review (features/ai/review.ts makes the same id). */
export function reviewId(week: string): string {
  return privateId(`rv-${week}`)
}
