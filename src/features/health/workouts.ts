import { differenceInCalendarDays } from 'date-fns'
import { formatNumber, msg, t, tn } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { WhoopWorkout } from '../../lib/whoop'
import type { Workout, WorkoutSet, WorkoutTemplate } from '../../types'
import { formatKg, joinList } from './format'

/* ---------- Finished workouts ---------- */

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Total volume in kg: the sum of reps × weight (sets without a weight add nothing). */
export function totalVolume(sets: WorkoutSet[]): number {
  return sets.reduce((sum, s) => sum + s.reps * (s.weight ?? 0), 0)
}

/** Sets grouped by exercise, in the order the exercises were first done. */
export function groupByExercise(sets: WorkoutSet[]): { exercise: string; sets: WorkoutSet[] }[] {
  const groups: { exercise: string; sets: WorkoutSet[] }[] = []
  for (const s of sets) {
    const g = groups.find((x) => same(x.exercise, s.exercise))
    if (g) g.sets.push(s)
    else groups.push({ exercise: s.exercise, sets: [s] })
  }
  return groups
}

/** Is `a` a better set than `b`? Heavier wins; at the same weight, more reps. */
function better(a: WorkoutSet, b: WorkoutSet): boolean {
  const wa = a.weight ?? 0
  const wb = b.weight ?? 0
  return wa > wb || (wa === wb && a.reps > b.reps)
}

/** The best set of each exercise (heaviest, then most reps). */
export function bestSets(sets: WorkoutSet[]): WorkoutSet[] {
  return groupByExercise(sets).map((g) => g.sets.reduce((best, s) => (better(s, best) ? s : best)))
}

/** Newest first: by date, then by when it was saved. */
export function sortWorkouts(workouts: Workout[]): Workout[] {
  return [...workouts].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
}

/** The sets of an exercise from the most recent workout that had it. */
export function previousSets(workouts: Workout[], exercise: string): WorkoutSet[] {
  for (const w of sortWorkouts(workouts)) {
    const sets = w.sets.filter((s) => same(s.exercise, exercise))
    if (sets.length) return sets
  }
  return []
}

/** "8 × 60 kg", or "12 reps" for a set without weight. */
export function formatSet(s: WorkoutSet): string {
  return s.weight ? `${formatNumber(s.reps)} × ${formatKg(s.weight)}` : tn(s.reps, '{n} reps', '{n} reps')
}

/** Short form for hints: "8×60, 8×60, 6×62.5" */
export function formatSetsShort(sets: WorkoutSet[]): string {
  return joinList(sets.map((s) => (s.weight ? `${formatNumber(s.reps)}×${formatNumber(s.weight, { maximumFractionDigits: 2 })}` : formatNumber(s.reps))))
}

/* ---------- Templates and what's next ---------- */

/** Templates in the order they were made (so Push, Pull, Legs stays in that order). */
export function sortTemplates(templates: WorkoutTemplate[]): WorkoutTemplate[] {
  return [...templates].sort((a, b) => a.createdAt - b.createdAt || a.name.localeCompare(b.name))
}

/** The template a workout came from (by id, or by name for older or empty-started ones). */
export function templateOf(w: Workout, templates: WorkoutTemplate[]): WorkoutTemplate | undefined {
  return templates.find((t) => t.id === w.templateId) ?? templates.find((t) => same(t.name, w.name))
}

/**
 * What to train next: the template after the one used most recently, going round in
 * order. The first template when none has been used yet.
 */
export function nextTemplate(templates: WorkoutTemplate[], workouts: Workout[]): WorkoutTemplate | undefined {
  const order = sortTemplates(templates)
  if (order.length === 0) return undefined
  for (const w of sortWorkouts(workouts)) {
    const t = templateOf(w, order)
    if (t) return order[(order.indexOf(t) + 1) % order.length]
  }
  return order[0]
}

/** "today", "yesterday", "3 days ago" */
export function daysAgo(date: string, today: string): string {
  const n = differenceInCalendarDays(fromKey(today), fromKey(date))
  if (n <= 0) return t('today')
  if (n === 1) return t('yesterday')
  return tn(n, '{n} day ago', '{n} days ago')
}

/** Whoop workouts that started on a given local day. */
export function whoopOn(workouts: WhoopWorkout[], date: string): WhoopWorkout[] {
  return workouts.filter((w) => {
    const d = new Date(w.start)
    return !Number.isNaN(d.getTime()) && toKey(d) === date
  })
}

/** In English here; saved in the app's language (see addStarterSplit). */
export const STARTER_SPLIT: { name: string; exercises: string[] }[] = [
  {
    name: msg('Push'),
    exercises: [msg('Bench press'), msg('Overhead press'), msg('Incline dumbbell press'), msg('Lateral raise'), msg('Triceps pushdown')],
  },
  {
    name: msg('Pull'),
    exercises: [msg('Pull-up'), msg('Barbell row'), msg('Lat pulldown'), msg('Face pull'), msg('Biceps curl')],
  },
  {
    name: msg('Legs'),
    exercises: [msg('Squat'), msg('Romanian deadlift'), msg('Leg press'), msg('Leg curl'), msg('Calf raise')],
  },
]

/* ---------- The workout in progress ---------- */

/** Inputs are kept as typed (e.g. "62." while typing 62.5). */
export interface DraftSet {
  reps: string
  weight: string
}

export interface DraftExercise {
  name: string
  sets: DraftSet[]
}

export interface WorkoutDraft {
  name: string
  templateId?: string
  /** yyyy-MM-dd, the day it was started */
  date: string
  startedAt: number
  exercises: DraftExercise[]
}

export function newDraft(template: WorkoutTemplate | undefined, now: Date): WorkoutDraft {
  return {
    name: template?.name ?? t('Workout'),
    templateId: template?.id,
    date: toKey(now),
    startedAt: now.getTime(),
    exercises: (template?.exercises ?? []).map((name) => ({ name, sets: [] })),
  }
}

/** A number from an input; accepts "62,5" as well as "62.5". NaN when blank or not a number. */
export function parseNum(s: string): number {
  const v = s.trim().replace(',', '.')
  return v === '' ? NaN : Number(v)
}

/** A logged set from the inputs, or null when the reps aren't filled in yet. */
export function draftSetToSet(exercise: string, s: DraftSet): WorkoutSet | null {
  const reps = Math.round(parseNum(s.reps))
  if (!Number.isFinite(reps) || reps <= 0) return null
  const weight = parseNum(s.weight)
  return Number.isFinite(weight) && weight > 0 ? { exercise, reps, weight } : { exercise, reps }
}

/** Every filled-in set of the draft, in order. */
export function draftSets(d: WorkoutDraft): WorkoutSet[] {
  const out: WorkoutSet[] = []
  for (const ex of d.exercises) {
    const name = ex.name.trim()
    if (!name) continue
    for (const s of ex.sets) {
      const set = draftSetToSet(name, s)
      if (set) out.push(set)
    }
  }
  return out
}

/** For prefilling: a finished set back into input text. */
export function setToDraft(s: WorkoutSet): DraftSet {
  return { reps: String(s.reps), weight: s.weight ? String(s.weight) : '' }
}

/** The workout in progress in a few words: "Push · 6 sets" */
export function draftSummary(d: WorkoutDraft): string {
  const n = draftSets(d).length
  return tn(n, '{name} · {n} set', '{name} · {n} sets', { name: d.name })
}
