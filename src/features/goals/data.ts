import { addDays } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db'
import { toKey } from '../../lib/dates'
import type { Goal } from '../../types'
import { HABIT_WINDOW, sortGoals, type GoalData } from './logic'

const NO_GOALS: Goal[] = []

/** Every goal: open ones in order, then achieved ones. */
export function useGoals(): Goal[] {
  return useLiveQuery(async () => sortGoals(await db.goals.toArray()), []) ?? NO_GOALS
}

/** What goal progress is worked out from (habit logs for the last month only). */
export function useGoalData(): GoalData | undefined {
  return useLiveQuery(async () => {
    const from = toKey(addDays(new Date(), -HABIT_WINDOW))
    const [tasks, lists, habits, habitLogs] = await Promise.all([
      db.tasks.toArray(),
      db.lists.toArray(),
      db.habits.toArray(),
      db.habitLogs.where('date').aboveOrEqual(from).toArray(),
    ])
    return { tasks, lists, habits, habitLogs }
  }, [])
}
