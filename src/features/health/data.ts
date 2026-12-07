import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { db } from '../../db'
import { useSetting } from '../../lib/hooks'
import type { Habit, HabitLog, Workout, WorkoutTemplate } from '../../types'
import type { WorkoutDraft } from './workouts'

const NO_HABITS: Habit[] = []
const NO_LOGS: HabitLog[] = []
const NO_TEMPLATES: WorkoutTemplate[] = []
const NO_WORKOUTS: Workout[] = []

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

/** The workout in progress lives on this device only, so closing the app doesn't lose it. */
const DRAFT_KEY = 'workout-draft'

interface DraftSetting {
  draft: WorkoutDraft | null
}

export function useStoredDraft(): WorkoutDraft | null {
  return useSetting<DraftSetting>(DRAFT_KEY, { draft: null })[0].draft
}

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
  return [draft, setDraft, ready]
}
