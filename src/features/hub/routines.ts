import { addDays } from 'date-fns'
import { msg } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { Routine, RoutineLog } from '../../types'

/**
 * Routines: short morning or evening checklists you tick through. A morning routine
 * is "due" from 4am until noon and an evening one from 6pm until midnight, so the Now
 * card can bring up the right one at the right time.
 */

export const WINDOWS: Record<'morning' | 'evening', [number, number]> = {
  morning: [4 * 60, 12 * 60],
  evening: [18 * 60, 24 * 60],
}

/** In English (msg): show with t(). */
export const WHEN_LABEL: Record<Routine['when'], string> = {
  morning: msg('Morning'),
  evening: msg('Evening'),
  any: msg('Any time'),
}

export function routineLogId(routineId: string, date: string): string {
  return `${routineId}:${date}`
}

/** Active routines in their order. */
export function sortRoutines(list: Routine[]): Routine[] {
  return list.filter((r) => !r.archived).sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
}

/** Ticked steps that still exist (steps can be removed after ticking). */
export function doneSteps(r: Pick<Routine, 'steps'>, log: Pick<RoutineLog, 'done'> | undefined): number[] {
  return [...new Set(log?.done ?? [])].filter((i) => i >= 0 && i < r.steps.length).sort((a, b) => a - b)
}

export function progressOf(r: Pick<Routine, 'steps'>, log: Pick<RoutineLog, 'done'> | undefined): { done: number; total: number; complete: boolean } {
  const done = doneSteps(r, log).length
  const total = r.steps.length
  return { done, total, complete: total > 0 && done >= total }
}

export function inWindow(when: Routine['when'], minutes: number): boolean {
  if (when === 'any') return false
  const [from, to] = WINDOWS[when]
  return minutes >= from && minutes < to
}

/** The first routine whose time it is and that isn't finished today. */
export function dueRoutine(routines: Routine[], logs: RoutineLog[], now: Date): Routine | null {
  const today = toKey(now)
  const mins = now.getHours() * 60 + now.getMinutes()
  for (const r of sortRoutines(routines)) {
    if (!r.steps.length || !inWindow(r.when, mins)) continue
    const log = logs.find((l) => l.routineId === r.id && l.date === today)
    if (!progressOf(r, log).complete) return r
  }
  return null
}

export function toggleStep(done: number[], i: number): number[] {
  return done.includes(i) ? done.filter((x) => x !== i) : [...done, i].sort((a, b) => a - b)
}

/**
 * Days in a row the routine was finished, counting back from today (or from
 * yesterday while today is still to do).
 */
export function routineStreak(r: Pick<Routine, 'id' | 'steps'>, logs: RoutineLog[], today: string): number {
  // A past day is judged by the steps it had then (logs from before `total` use today's).
  const finished = (l: RoutineLog) => (l.date < today && l.total ? new Set(l.done).size >= l.total : progressOf(r, l).complete)
  const complete = new Set(logs.filter((l) => l.routineId === r.id && finished(l)).map((l) => l.date))
  let day = complete.has(today) ? today : toKey(addDays(fromKey(today), -1))
  let n = 0
  while (complete.has(day) && n < 3660) {
    n++
    day = toKey(addDays(fromKey(day), -1))
  }
  return n
}

/** After editing steps, keep today's ticks on the steps that are still there. */
export function remapDone(oldSteps: string[], newSteps: string[], done: number[]): number[] {
  const used = new Set<number>()
  const out: number[] = []
  for (const i of done) {
    const text = oldSteps[i]
    if (text === undefined) continue
    const j = newSteps.findIndex((s, k) => s === text && !used.has(k))
    if (j >= 0) {
      used.add(j)
      out.push(j)
    }
  }
  return out.sort((a, b) => a - b)
}

/**
 * Ready-made examples to start from (only added when you tap one). In English (msg):
 * they're translated with t() when one is picked, and saved in the language you saw.
 */
export const ROUTINE_EXAMPLES: { name: string; when: Routine['when']; steps: string[] }[] = [
  { name: msg('Morning routine'), when: 'morning', steps: [msg('Glass of water'), msg('Make the bed'), msg('Stretch for 5 minutes'), msg('Look at today’s plan')] },
  {
    name: msg('Evening routine'),
    when: 'evening',
    steps: [msg('Tidy up for 10 minutes'), msg('Get things ready for tomorrow'), msg('Phone on charge, away from bed'), msg('Read for 15 minutes')],
  },
]
