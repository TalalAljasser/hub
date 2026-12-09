import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { db, getOwn } from '../../db'
import { useSetting } from '../../lib/hooks'
import { HISTORY_KEY } from '../../lib/whoop'
import type { Habit, HabitLog, HealthDay, Meal, Workout, WorkoutTemplate } from '../../types'
import type { WhoopDay } from './coach'
import { waterId } from './food'
import type { WorkoutDraft } from './workouts'

const NO_HABITS: Habit[] = []
const NO_LOGS: HabitLog[] = []
const NO_TEMPLATES: WorkoutTemplate[] = []
const NO_WORKOUTS: Workout[] = []
const NO_MEALS: Meal[] = []
const NO_DAYS: HealthDay[] = []
const NO_HISTORY: WhoopDay[] = []

export function useHabits(): Habit[] {
  return useLiveQuery(() => db.habits.toArray(), []) ?? NO_HABITS
}

/** Every habit log (a few rows per day, so this stays small). */
export function useAllHabitLogs(): HabitLog[] {
  return useLiveQuery(() => db.habitLogs.toArray(), []) ?? NO_LOGS
}

export function useHabitLogsOn(date: string): HabitLog[] {
  return useLiveQuery(() => db.habitLogs.where('date').equals(date).toArray(), [date]) ?? NO_LOGS
}

export function useTemplates(): WorkoutTemplate[] {
  return useLiveQuery(() => db.workoutTemplates.toArray(), []) ?? NO_TEMPLATES
}

export function useWorkouts(): Workout[] {
  return useLiveQuery(() => db.workouts.toArray(), []) ?? NO_WORKOUTS
}

export function useMealsOn(date: string): Meal[] {
  return useLiveQuery(() => db.meals.where('date').equals(date).toArray(), [date]) ?? NO_MEALS
}

/** Water drunk on a day, ml (undefined while loading). */
export function useWaterOn(date: string): number | undefined {
  return useLiveQuery(() => getOwn(db.water, waterId(date)).then((w) => w?.ml ?? 0), [date])
}

/** Apple Health days from `from` (yyyy-MM-dd) on. */
export function useHealthDays(from: string): HealthDay[] {
  return useLiveQuery(() => db.healthDays.where('date').aboveOrEqual(from).toArray(), [from]) ?? NO_DAYS
}

/** Whoop's daily numbers kept on this device (for "compared with your usual"). */
export function useWhoopHistory(): WhoopDay[] {
  return useLiveQuery(() => db.kv.get(HISTORY_KEY).then((r) => (Array.isArray(r?.value) ? (r.value as WhoopDay[]) : NO_HISTORY)), []) ?? NO_HISTORY
}

/** The workout in progress lives on this device only, so closing the app doesn't lose it. */
const DRAFT_KEY = 'workout-draft'

interface DraftSetting {
  draft: WorkoutDraft | null
}

export function useStoredDraft(): WorkoutDraft | null {
  return useSetting<DraftSetting>(DRAFT_KEY, { draft: null })[0].draft
}

/** The open logger's setter, so Undo reaches it (even after Health was closed and opened again). */
let liveSetDraft: Dispatch<SetStateAction<WorkoutDraft | null>> | null = null

/**
 * The in-progress workout for editing: kept in React state (so typing stays snappy)
 * and saved to the device after every change.
 */
export function useDraft(): [WorkoutDraft | null, Dispatch<SetStateAction<WorkoutDraft | null>>, boolean] {
  const [stored, save, loaded] = useSetting<DraftSetting>(DRAFT_KEY, { draft: null })
  const [draft, setDraft] = useState<WorkoutDraft | null>(null)
  const [ready, setReady] = useState(false)
  if (loaded && !ready) {
    setReady(true)
    setDraft(stored.draft)
  }
  useEffect(() => {
    if (ready) void save({ draft })
  }, [draft, ready, save])
  useEffect(() => {
    if (!ready) return
    liveSetDraft = setDraft
    return () => {
      if (liveSetDraft === setDraft) liveSetDraft = null
    }
  }, [ready])
  return [draft, setDraft, ready]
}

/**
 * For Undo: changes the workout in progress, on screen when the logger is open, otherwise
 * the copy saved on the device (it's read from there when Health opens again).
 */
export async function changeDraft(change: (d: WorkoutDraft | null) => WorkoutDraft | null): Promise<void> {
  if (liveSetDraft) return liveSetDraft(change)
  await db.transaction('rw', db.kv, async () => {
    const cur = ((await db.kv.get(DRAFT_KEY))?.value as DraftSetting | undefined)?.draft ?? null
    await db.kv.put({ key: DRAFT_KEY, value: { draft: change(cur) } })
  })
}
