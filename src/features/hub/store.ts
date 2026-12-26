import { useLiveQuery } from 'dexie-react-hooks'
import { db, newId } from '../../db'
import { toast } from '../../components/Toast'
import { t } from '../../i18n'
import type { ColorName, Countdown, Routine, RoutineLog } from '../../types'
import { progressOf, remapDone, routineLogId, sortRoutines, toggleStep } from './routines'

/* Countdowns and routines: saving, deleting (with Undo) and reading them. */

const NO_COUNTDOWNS: Countdown[] = []
const NO_ROUTINES: Routine[] = []
const NO_LOGS: RoutineLog[] = []

/* ---------- Countdowns ---------- */

export function useCountdowns(): Countdown[] | undefined {
  return useLiveQuery(() => db.countdowns.toArray(), [])
}

export function useCountdownsOrEmpty(): Countdown[] {
  return useCountdowns() ?? NO_COUNTDOWNS
}

export type CountdownInput = Pick<Countdown, 'title' | 'date' | 'time' | 'color' | 'pinned'>

export async function saveCountdown(input: CountdownInput, id?: string): Promise<Countdown> {
  const now = Date.now()
  const prev = id ? await db.countdowns.get(id) : undefined
  const row: Countdown = { ...prev, ...input, title: input.title.trim(), id: prev?.id ?? newId(), createdAt: prev?.createdAt ?? now, updatedAt: now }
  if (!row.time) delete row.time
  await db.countdowns.put(row)
  return row
}

export async function setPinned(c: Countdown, pinned: boolean): Promise<void> {
  await db.countdowns.update(c.id, { pinned: pinned ? 1 : 0, updatedAt: Date.now() })
  toast(pinned ? t('“{title}” is on your hub', { title: c.title }) : t('“{title}” is off your hub', { title: c.title }), {
    undo: () => db.countdowns.update(c.id, { pinned: c.pinned, updatedAt: Date.now() }).then(() => undefined),
  })
}

/* ---------- Routines ---------- */

/** Active routines in order; undefined while loading. */
export function useRoutines(): Routine[] | undefined {
  return useLiveQuery(() => db.routines.toArray().then(sortRoutines), [])
}

export function useRoutinesOrEmpty(): Routine[] {
  return useRoutines() ?? NO_ROUTINES
}

/** Every routine's ticks for a day. */
export function useRoutineLogsOn(date: string): RoutineLog[] {
  return useLiveQuery(() => db.routineLogs.where('date').equals(date).toArray(), [date]) ?? NO_LOGS
}

/** One routine's logs, for its streak. */
export function useRoutineLogs(routineId: string | undefined): RoutineLog[] {
  return useLiveQuery(() => (routineId ? db.routineLogs.where('routineId').equals(routineId).toArray() : NO_LOGS), [routineId]) ?? NO_LOGS
}

export interface RoutineInput {
  name: string
  when: Routine['when']
  steps: string[]
  color: ColorName
}

export async function saveRoutine(input: RoutineInput, id: string | undefined, today: string): Promise<Routine> {
  const now = Date.now()
  const steps = input.steps.map((s) => s.trim()).filter(Boolean)
  return db.transaction('rw', db.routines, db.routineLogs, async () => {
    const prev = id ? await db.routines.get(id) : undefined
    const order = prev?.order ?? (await db.routines.count())
    const row: Routine = {
      id: prev?.id ?? newId(),
      name: input.name.trim() || t('Routine'),
      when: input.when,
      steps,
      color: input.color,
      order,
      archived: prev?.archived ?? 0,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    }
    await db.routines.put(row)
    // Keep today's ticks on the steps that are still there.
    if (prev) {
      const log = await db.routineLogs.get(routineLogId(row.id, today))
      if (log) await db.routineLogs.put({ ...log, done: remapDone(prev.steps, steps, log.done), total: steps.length, updatedAt: now })
      // A new step mustn't unfinish past days: note how many there were then.
      if (prev.steps.length !== steps.length) {
        await db.routineLogs
          .where('routineId')
          .equals(row.id)
          .filter((l) => l.date !== today && l.total === undefined)
          .modify({ total: prev.steps.length, updatedAt: now })
      }
    }
    return row
  })
}

/** Ticks a step for a day; returns true when that finished the routine. */
export async function tickStep(r: Routine, date: string, step: number): Promise<boolean> {
  return db.transaction('rw', db.routineLogs, async () => {
    const id = routineLogId(r.id, date)
    const cur = await db.routineLogs.get(id)
    const before = progressOf(r, cur).complete
    const done = toggleStep(cur?.done ?? [], step)
    await db.routineLogs.put({ id, routineId: r.id, date, done, total: r.steps.length, updatedAt: Date.now() })
    return !before && progressOf(r, { done }).complete
  })
}

/** Starts today over. */
export async function resetRoutineDay(r: Routine, date: string): Promise<void> {
  const id = routineLogId(r.id, date)
  const cur = await db.routineLogs.get(id)
  if (!cur) return
  await db.routineLogs.delete(id)
  toast(t('Ticks cleared for today'), { undo: () => db.routineLogs.put(cur).then(() => undefined) })
}
