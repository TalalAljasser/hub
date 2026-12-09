import { db, newId } from '../../db'
import { t } from '../../i18n'
import type { Habit, Workout, WorkoutSet, WorkoutTemplate } from '../../types'
import { removeGroupWithUndo } from '../school/undo'
import { logId, moveInOrder, sortHabits } from './habits'
import { STARTER_SPLIT } from './workouts'

/* ---------- Habits ---------- */

export type HabitInput = Pick<Habit, 'name' | 'color' | 'target' | 'unit'>

function clean(input: HabitInput): HabitInput {
  return {
    name: input.name.trim(),
    color: input.color,
    target: Math.max(1, Math.round(input.target) || 1),
    unit: input.unit?.trim() || undefined,
  }
}

export async function addHabit(input: HabitInput): Promise<Habit> {
  return db.transaction('rw', db.habits, async () => {
    const all = await db.habits.toArray()
    const now = Date.now()
    const habit: Habit = {
      id: newId(),
      ...clean(input),
      order: all.reduce((m, h) => Math.max(m, h.order + 1), 0),
      archived: 0,
      createdAt: now,
      updatedAt: now,
    }
    await db.habits.add(habit)
    return habit
  })
}

export async function updateHabit(id: string, input: HabitInput) {
  const c = clean(input)
  // update() can't clear a field with undefined, so take the unit off explicitly.
  await db.habits.where('id').equals(id).modify((h) => {
    h.name = c.name
    h.color = c.color
    h.target = c.target
    if (c.unit) h.unit = c.unit
    else delete h.unit
    h.updatedAt = Date.now()
  })
}

export async function setHabitArchived(id: string, archived: boolean) {
  await db.transaction('rw', db.habits, async () => {
    const all = await db.habits.toArray()
    // A restored habit goes to the end of the list.
    const order = archived ? undefined : all.reduce((m, h) => Math.max(m, h.order + 1), 0)
    await db.habits.update(id, { archived: archived ? 1 : 0, ...(order !== undefined && { order }), updatedAt: Date.now() })
  })
}

/** Deletes a habit and its whole history, with Undo (which puts both back). */
export async function removeHabit(habit: Pick<Habit, 'id' | 'name'>) {
  const logs = await db.habitLogs.where('habitId').equals(habit.id).primaryKeys()
  await removeGroupWithUndo(
    [
      { table: 'habits', ids: [habit.id] },
      { table: 'habitLogs', ids: logs },
    ],
    t('“{name}” deleted', { name: habit.name }),
  )
}

/** Moves a habit up (-1) or down (+1) among the active ones, renumbering them all. */
export async function moveHabit(id: string, dir: -1 | 1) {
  await db.transaction('rw', db.habits, async () => {
    const active = sortHabits(await db.habits.toArray())
    const ids = moveInOrder(
      active.map((h) => h.id),
      id,
      dir,
    )
    const now = Date.now()
    await Promise.all(ids.map((hid, i) => (active.find((h) => h.id === hid)?.order === i ? null : db.habits.update(hid, { order: i, updatedAt: now }))))
  })
}

/** Adds (or with -1 takes away) one from a habit's count on a day. */
export async function bumpHabit(habitId: string, date: string, delta: number) {
  const id = logId(habitId, date)
  await db.transaction('rw', db.habitLogs, async () => {
    const cur = await db.habitLogs.get(id)
    const count = Math.max(0, (cur?.count ?? 0) + delta)
    if (count === 0) {
      if (cur) await db.habitLogs.delete(id)
      return
    }
    await db.habitLogs.put({ id, habitId, date, count, updatedAt: Date.now() })
  })
}

/* ---------- Workout templates ---------- */

export async function saveTemplate(tpl: { id?: string; name: string; exercises: string[] }): Promise<string> {
  const now = Date.now()
  const name = tpl.name.trim()
  const exercises = tpl.exercises.map((e) => e.trim()).filter(Boolean)
  if (tpl.id) {
    await db.workoutTemplates.update(tpl.id, { name, exercises, updatedAt: now })
    return tpl.id
  }
  const id = newId()
  await db.workoutTemplates.add({ id, name, exercises, createdAt: now, updatedAt: now })
  return id
}

export async function deleteTemplate(id: string) {
  await db.workoutTemplates.delete(id)
}

/** One tap: Push, Pull and Legs with sensible exercises (in that order), named in the app's language. */
export async function addStarterSplit() {
  const now = Date.now()
  const rows: WorkoutTemplate[] = STARTER_SPLIT.map((day, i) => ({
    id: newId(),
    name: t(day.name),
    exercises: day.exercises.map((e) => t(e)),
    createdAt: now + i,
    updatedAt: now + i,
  }))
  await db.workoutTemplates.bulkAdd(rows)
}

/* ---------- Workouts ---------- */

export async function saveWorkout(w: { date: string; name: string; templateId?: string; sets: WorkoutSet[] }): Promise<Workout> {
  const now = Date.now()
  const workout: Workout = {
    id: newId(),
    date: w.date,
    name: w.name.trim() || t('Workout'),
    ...(w.templateId && { templateId: w.templateId }),
    sets: w.sets,
    createdAt: now,
    updatedAt: now,
  }
  await db.workouts.add(workout)
  return workout
}

export async function deleteWorkout(id: string) {
  await db.workouts.delete(id)
}
