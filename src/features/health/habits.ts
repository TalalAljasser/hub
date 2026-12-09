import { addDays } from 'date-fns'
import { formatNumber, msg, t } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { ColorName, Habit, HabitLog } from '../../types'

/** A habit's log for one day has a fixed id, so each day has at most one row. */
export function logId(habitId: string, date: string): string {
  return `${habitId}:${date}`
}

/** Done for the day once the count reaches the target (at least 1). */
export function isMet(count: number, target: number): boolean {
  return count >= Math.max(1, target)
}

/** How far through the day's target, 0 to 1. */
export function progress(count: number, target: number): number {
  return Math.min(1, Math.max(0, count) / Math.max(1, target))
}

export function shiftDay(key: string, days: number): string {
  return toKey(addDays(fromKey(key), days))
}

/** Counts by log id (habitId:date), for quick lookups. */
export function countMap(logs: HabitLog[]): Map<string, number> {
  return new Map(logs.map((l) => [l.id, l.count]))
}

export type CountOn = (date: string) => number

/** Looks up one habit's count on a day. */
export function countsFor(map: Map<string, number>, habitId: string): CountOn {
  return (date) => map.get(logId(habitId, date)) ?? 0
}

/**
 * Consecutive days the target was met, ending today. Today counts once it's met;
 * until then the streak runs up to yesterday, so it doesn't drop to 0 each morning.
 */
export function streak(countOn: CountOn, target: number, today: string, limit = 3660): number {
  let day = isMet(countOn(today), target) ? today : shiftDay(today, -1)
  let n = 0
  while (n < limit && isMet(countOn(day), target)) {
    n++
    day = shiftDay(day, -1)
  }
  return n
}

export interface DayMark {
  date: string
  count: number
  met: boolean
}

/** The last `n` days (oldest first, ending today) with their counts. */
export function lastDays(countOn: CountOn, target: number, today: string, n = 7): DayMark[] {
  return Array.from({ length: n }, (_, i) => {
    const date = shiftDay(today, i - (n - 1))
    const count = countOn(date)
    return { date, count, met: isMet(count, target) }
  })
}

/** Active habits in their chosen order. */
export function sortHabits(habits: Habit[]): Habit[] {
  return habits
    .filter((h) => !h.archived)
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
}

/**
 * The ids in their new order after moving one up (-1) or down (+1). Unchanged
 * when it's already at that end.
 */
export function moveInOrder(ids: string[], id: string, dir: -1 | 1): string[] {
  const i = ids.indexOf(id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= ids.length) return ids
  const next = [...ids]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

export interface HabitPreset {
  name: string
  target: number
  unit?: string
  color: ColorName
}

export const HABIT_PRESETS: HabitPreset[] = [
  { name: msg('Water'), target: 8, unit: msg('glasses'), color: 'sky' },
  { name: msg('Read'), target: 1, color: 'amber' },
  { name: msg('Walk'), target: 1, color: 'lime' },
  { name: msg('No sugar'), target: 1, color: 'rose' },
]

/** A preset in the app's language (a habit keeps the name and unit it was saved with). */
export function localPreset(p: HabitPreset): HabitPreset {
  return { ...p, name: t(p.name), ...(p.unit && { unit: t(p.unit) }) }
}

/** "Water · 8 glasses", "Read · 1" */
export function presetLabel(p: HabitPreset): string {
  return `${p.name} · ${formatNumber(p.target)}${p.unit ? ` ${p.unit}` : ''}`
}
