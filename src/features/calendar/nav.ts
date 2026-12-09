import { addDays, addMonths, eachDayOfInterval, endOfMonth, endOfWeek, startOfMonth, startOfWeek, type Day } from 'date-fns'
import { fromKey, toKey } from '../../lib/dates'

/** Calendar views and moving between them: which days each shows, and what Previous/Next do. */

export type View = 'month' | 'week' | 'day'

/** Days a week view shows: the whole week on a laptop, three days on a phone. */
export function weekDays(wide: boolean): number {
  return wide ? 7 : 3
}

/** The days on screen, yyyy-MM-dd. */
export function daysFor(view: View, anchor: string, wide: boolean, weekStartsOn: Day): string[] {
  const a = fromKey(anchor)
  if (view === 'day') return [anchor]
  if (view === 'week') {
    const first = wide ? startOfWeek(a, { weekStartsOn }) : a
    return Array.from({ length: weekDays(wide) }, (_, i) => toKey(addDays(first, i)))
  }
  return eachDayOfInterval({
    start: startOfWeek(startOfMonth(a), { weekStartsOn }),
    end: endOfWeek(endOfMonth(a), { weekStartsOn }),
  }).map(toKey)
}

/** The day to show after Previous (-1) or Next (+1). */
export function stepAnchor(view: View, anchor: string, wide: boolean, dir: 1 | -1): string {
  const a = fromKey(anchor)
  if (view === 'month') return toKey(addMonths(a, dir))
  if (view === 'week') return toKey(addDays(a, dir * weekDays(wide)))
  return toKey(addDays(a, dir))
}

/**
 * A finished touch: a quick, mostly sideways swipe moves on (+1, finger to the left) or
 * back (-1). Swipes from the very left edge are the phone's own Back gesture.
 */
export function swipeDir(dx: number, dy: number, ms: number, startX: number): 1 | -1 | 0 {
  if (startX < 24 || ms > 800) return 0
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0
  return dx < 0 ? 1 : -1
}

/** The first day of the week where you are (moved to lib/dates, with the setting). */
export { weekStartFor } from '../../lib/dates'
