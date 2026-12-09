import { t, tn } from '../../i18n'
import type { Workout, WorkoutSet } from '../../types'
import { formatKg } from './format'

/**
 * Workout progress: personal records per exercise, an estimated one-rep max, progress
 * over time, and the plates to load for a weight.
 */

const keyOf = (name: string) => name.trim().toLowerCase()
const round1 = (n: number) => Math.round(n * 10) / 10

/** Estimated one-rep max (Epley): weight × (1 + reps / 30). One rep is the weight itself. */
export function e1rm(weight: number | undefined, reps: number): number {
  if (!weight || weight <= 0 || reps <= 0) return 0
  return reps === 1 ? weight : round1(weight * (1 + reps / 30))
}

export interface ExerciseRecord {
  /** As last written */
  exercise: string
  key: string
  /** Heaviest set (then most reps at that weight). */
  best?: { weight: number; reps: number; date: string }
  bestE1rm?: { value: number; weight: number; reps: number; date: string }
  /** Most reps in one set without weight (pull-ups, push-ups…). */
  mostReps?: { reps: number; date: string }
  workouts: number
  lastDate: string
}

const byDate = (a: Workout, b: Workout) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt

/** Records for every exercise, most recently trained first. */
export function personalRecords(workouts: Workout[]): ExerciseRecord[] {
  const map = new Map<string, ExerciseRecord>()
  for (const w of [...workouts].sort(byDate)) {
    const seen = new Set<string>()
    for (const s of w.sets) {
      const key = keyOf(s.exercise)
      if (!key) continue
      const r = map.get(key) ?? { exercise: s.exercise.trim(), key, workouts: 0, lastDate: w.date }
      r.exercise = s.exercise.trim()
      r.lastDate = w.date
      if (!seen.has(key)) {
        seen.add(key)
        r.workouts++
      }
      if (s.weight && s.weight > 0) {
        if (!r.best || s.weight > r.best.weight || (s.weight === r.best.weight && s.reps > r.best.reps)) r.best = { weight: s.weight, reps: s.reps, date: w.date }
        const est = e1rm(s.weight, s.reps)
        if (!r.bestE1rm || est > r.bestE1rm.value) r.bestE1rm = { value: est, weight: s.weight, reps: s.reps, date: w.date }
      } else if (!r.mostReps || s.reps > r.mostReps.reps) {
        r.mostReps = { reps: s.reps, date: w.date }
      }
      map.set(key, r)
    }
  }
  return [...map.values()].sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.exercise.localeCompare(b.exercise))
}

export interface ProgressPoint {
  date: string
  /** Best estimated 1RM that day (0 without weights). */
  e1rm: number
  /** Heaviest weight that day. */
  top: number
  /** Most reps in a set that day. */
  reps: number
  /** reps × weight that day. */
  volume: number
}

/** One point per day the exercise was done, oldest first. */
export function exerciseProgress(workouts: Workout[], exercise: string): ProgressPoint[] {
  const key = keyOf(exercise)
  const days = new Map<string, ProgressPoint>()
  for (const w of workouts) {
    for (const s of w.sets) {
      if (keyOf(s.exercise) !== key) continue
      const p = days.get(w.date) ?? { date: w.date, e1rm: 0, top: 0, reps: 0, volume: 0 }
      p.e1rm = Math.max(p.e1rm, e1rm(s.weight, s.reps))
      p.top = Math.max(p.top, s.weight ?? 0)
      p.reps = Math.max(p.reps, s.reps)
      p.volume += s.reps * (s.weight ?? 0)
      days.set(w.date, p)
    }
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export interface NewRecord {
  exercise: string
  kind: 'weight' | 'e1rm' | 'reps'
  text: string
}

/** Records beaten by `sets` compared with `before` (exercises done for the first time don't count). */
export function newRecords(before: Workout[], sets: WorkoutSet[]): NewRecord[] {
  const prev = new Map(personalRecords(before).map((r) => [r.key, r]))
  const now = personalRecords([{ id: 'new', date: '9999-12-31', name: '', sets, createdAt: 0, updatedAt: 0 }])
  const out: NewRecord[] = []
  for (const r of now) {
    const p = prev.get(r.key)
    if (!p) continue
    if (r.best && (!p.best || r.best.weight > p.best.weight)) {
      out.push({
        exercise: r.exercise,
        kind: 'weight',
        text: t('{exercise}: {weight} × {reps}, your heaviest yet', { exercise: r.exercise, weight: formatKg(r.best.weight), reps: r.best.reps }),
      })
    } else if (r.bestE1rm && p.bestE1rm && r.bestE1rm.value > p.bestE1rm.value) {
      out.push({
        exercise: r.exercise,
        kind: 'e1rm',
        text: t('{exercise}: {weight} × {reps}, best estimated max yet', { exercise: r.exercise, weight: formatKg(r.bestE1rm.weight), reps: r.bestE1rm.reps }),
      })
    } else if (r.mostReps && (!p.mostReps || r.mostReps.reps > p.mostReps.reps) && !r.best) {
      out.push({ exercise: r.exercise, kind: 'reps', text: tn(r.mostReps.reps, '{exercise}: {n} reps, your most yet', '{exercise}: {n} reps, your most yet', { exercise: r.exercise }) })
    }
  }
  return out
}

/* ---------- Plates ---------- */

export const KG_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25]
export const BARS = [20, 15, 10]

export interface PlateLoad {
  /** Plates on each side, heaviest first. */
  perSide: number[]
  /** What the bar weighs loaded like that. */
  total: number
  /** Asked for minus loaded (left over when it can't be made exactly). */
  off: number
}

/** The plates for each side of the bar to make `target` (as close as possible, never over). */
export function platesFor(target: number, bar = 20, plates: number[] = KG_PLATES): PlateLoad {
  const perSide: number[] = []
  let side = (target - bar) / 2
  for (const p of [...plates].sort((a, b) => b - a)) {
    while (side >= p - 1e-9) {
      perSide.push(p)
      side -= p
    }
  }
  const total = round2(bar + 2 * perSide.reduce((a, b) => a + b, 0))
  return { perSide, total, off: round2(target - total) }
}

const round2 = (n: number) => Math.round(n * 100) / 100
