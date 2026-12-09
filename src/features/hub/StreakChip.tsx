import { useLiveQuery } from 'dexie-react-hooks'
import { Flame } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { db } from '../../db'
import { t, tn } from '../../i18n'
import { todayKey } from '../../lib/dates'
import { usePref, setPref } from '../../lib/prefs'
import { isMet } from '../health/habits'
import { celebrate } from './celebrate'
import { DEFAULT_STREAK, markForToday, taskStreak, withMark, type DayMark, type StreakPrefs } from './streak'

/**
 * Watches today from the hub (it stays mounted under any open section): keeps the
 * task streak up to date and celebrates when today's tasks are all done or every
 * habit ring is closed. Only changes seen while the app is open celebrate, never
 * what was already true when it opened. Returns the streak.
 */
export function useHubWatchers(now: Date): number {
  const today = todayKey(now)
  const tasks = useLiveQuery(() => db.tasks.toArray(), [])
  const [prefs, , loaded] = usePref<StreakPrefs>('hub-streak', DEFAULT_STREAK)
  const mark: DayMark | null | undefined = tasks ? markForToday(tasks, today) : undefined

  // Remember how today stands (synced, so every device shows the same streak).
  const stored = prefs.days[today] ?? null
  useEffect(() => {
    if (!loaded || mark === undefined || stored === mark) return
    void setPref<StreakPrefs>('hub-streak', { days: withMark(prefs.days, today, mark) })
  }, [loaded, mark, stored, prefs.days, today])

  // Tasks: celebrate going from "some still open" to "all done".
  const lastMark = useRef<{ day: string; mark: DayMark | null } | null>(null)
  useEffect(() => {
    if (mark === undefined) return
    const prev = lastMark.current
    lastMark.current = { day: today, mark }
    if (prev && prev.day === today && prev.mark === null && mark === 'cleared') celebrate({ message: t('All done for today') })
  }, [mark, today])

  // Habits: celebrate the last ring closing.
  const ringsClosed = useLiveQuery(async () => {
    const [habits, logs] = await Promise.all([db.habits.toArray(), db.habitLogs.where('date').equals(today).toArray()])
    const active = habits.filter((h) => !h.archived)
    if (active.length === 0) return null
    const counts = new Map(logs.map((l) => [l.habitId, l.count]))
    return active.every((h) => isMet(counts.get(h.id) ?? 0, h.target))
  }, [today])
  const lastRings = useRef<{ day: string; closed: boolean | null } | null>(null)
  useEffect(() => {
    if (ringsClosed === undefined) return
    const prev = lastRings.current
    lastRings.current = { day: today, closed: ringsClosed }
    if (prev && prev.day === today && prev.closed === false && ringsClosed === true) celebrate({ message: t('Every habit ring closed') })
  }, [ringsClosed, today])

  return mark === undefined ? taskStreak(prefs.days, today) : taskStreak(withMark(prefs.days, today, mark), today)
}

/** "5-day streak", shown from two days in a row. */
export function StreakChip({ streak }: { streak: number }) {
  if (streak < 2) return null
  return (
    <span
      className="animate-enter inline-flex shrink-0 items-center gap-1 rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-700 tabular-nums dark:bg-orange-500/15 dark:text-orange-300"
      title={tn(streak, 'You’ve cleared your tasks {n} day in a row', 'You’ve cleared your tasks {n} days in a row')}
    >
      <Flame size={12} fill="currentColor" /> {tn(streak, '{n}-day streak', '{n}-day streak')}
    </span>
  )
}
