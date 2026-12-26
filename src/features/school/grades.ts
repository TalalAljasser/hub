import { msg } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import type { Assessment, Course } from '../../types'

/** GPA out of 4.0 or 5.0. */
export type GpaScale = 4 | 5

export interface GpaPref {
  scale: GpaScale
  /** Goal percentage per course id, for the "needed on the rest" helper. */
  goals?: Record<string, number>
  /** What "What do I need?" lists; missing = UK classes in the UK, letters elsewhere. */
  targetSet?: TargetSet
  /** Your own target percentages (targetSet 'custom'). */
  customTargets?: number[]
  /** A term GPA to aim for. */
  gpaGoal?: number
  /** The goal as typed, and on which scale, kept across scale switches. */
  gpaGoalFrom?: Course['gradePointsFrom']
}

export const DEFAULT_GPA_PREF: GpaPref = { scale: 4 }

export const DEFAULT_GOAL = 90

export interface GradeBand {
  /** Lowest percentage for this band. */
  min: number
  points: number
  letter: string
}

/** Highest band first; the last one catches everything below. */
export const SCALES: Record<GpaScale, GradeBand[]> = {
  5: [
    { min: 95, points: 5, letter: 'A+' },
    { min: 90, points: 4.75, letter: 'A' },
    { min: 85, points: 4.5, letter: 'B+' },
    { min: 80, points: 4, letter: 'B' },
    { min: 75, points: 3.5, letter: 'C+' },
    { min: 70, points: 3, letter: 'C' },
    { min: 65, points: 2.5, letter: 'D+' },
    { min: 60, points: 2, letter: 'D' },
    { min: -Infinity, points: 1, letter: 'F' },
  ],
  4: [
    { min: 90, points: 4, letter: 'A' },
    { min: 85, points: 3.5, letter: 'B+' },
    { min: 80, points: 3, letter: 'B' },
    { min: 75, points: 2.5, letter: 'C+' },
    { min: 70, points: 2, letter: 'C' },
    { min: 65, points: 1.5, letter: 'D+' },
    { min: 60, points: 1, letter: 'D' },
    { min: -Infinity, points: 0, letter: 'F' },
  ],
}

/** Rounds away float noise (e.g. 89.99999999) before comparing with band edges. */
function clean(n: number): number {
  return Math.round(n * 1000) / 1000
}

export function bandForPercent(percent: number, scale: GpaScale): GradeBand {
  const p = clean(percent)
  return SCALES[scale].find((b) => p >= b.min) ?? SCALES[scale][SCALES[scale].length - 1]
}

/** The band a set number of grade points falls in (the highest band not above it). */
export function bandForPoints(points: number, scale: GpaScale): GradeBand {
  const p = clean(points)
  return SCALES[scale].find((b) => p >= b.points) ?? SCALES[scale][SCALES[scale].length - 1]
}

/**
 * Grade points set on one scale, moved to another by grade band (A on 4.0 is 4,
 * on 5.0 it's 4.75), so switching scales doesn't turn an A into a B.
 */
export function convertPoints(points: number, from: GpaScale, to: GpaScale): number {
  if (from === to) return points
  return bandForPercent(bandForPoints(points, from).min, to).points
}

/**
 * Points moved to another scale, always converted from what was first entered, so
 * switching back gives the same number. `original` counts only while it still explains
 * `value` (an older app may have changed the value and left it behind).
 */
export function moveScale(value: number, original: Course['gradePointsFrom'], from: GpaScale, to: GpaScale) {
  const kept = original && convertPoints(original.points, original.scale, from) === value ? original : { scale: from, points: value }
  return { points: convertPoints(kept.points, kept.scale, to), original: kept }
}

type Item = Pick<Assessment, 'weight' | 'score'>

const graded = (a: Item): a is Item & { score: number } => typeof a.score === 'number' && Number.isFinite(a.score)

export interface CourseGrade {
  /** Weighted average over graded work, or null when nothing is graded yet. */
  percent: number | null
  /** Weight (in %) of the work graded so far. */
  gradedWeight: number
  /** Weight of every assessment added, graded or not. */
  totalWeight: number
}

/** Current grade = Σ(score × weight) / Σ(weight of graded items). */
export function courseGrade(items: Item[]): CourseGrade {
  let earned = 0
  let gradedWeight = 0
  let totalWeight = 0
  for (const a of items) {
    const w = Math.max(0, a.weight || 0)
    totalWeight += w
    if (graded(a)) {
      earned += a.score * w
      gradedWeight += w
    }
  }
  return {
    percent: gradedWeight > 0 ? clean(earned / gradedWeight) : null,
    gradedWeight: clean(gradedWeight),
    totalWeight: clean(totalWeight),
  }
}

export interface Needed {
  /** Average score needed on everything not graded yet. */
  score: number
  /** Weight (in %) still to come. */
  remaining: number
}

/**
 * What you need to average on the rest of the course to finish on `target` %.
 * The course counts as 100% (or the sum of the weights, if that's more), so work
 * not added yet still counts as "the rest". Null when nothing is left to grade.
 */
export function neededForTarget(items: Item[], target: number): Needed | null {
  const { gradedWeight, totalWeight } = courseGrade(items)
  const total = Math.max(100, totalWeight)
  const remaining = clean(total - gradedWeight)
  if (remaining <= 0) return null
  const earned = items.filter(graded).reduce((n, a) => n + a.score * Math.max(0, a.weight || 0), 0)
  return { score: clean((target * total - earned) / remaining), remaining }
}

export interface CoursePoints {
  points: number
  letter: string
  /** 'set' = final grade entered by hand; 'scores' = worked out from the current percentage. */
  source: 'set' | 'scores'
}

export function coursePoints(course: Pick<Course, 'gradePoints'>, items: Item[], scale: GpaScale): CoursePoints | null {
  if (typeof course.gradePoints === 'number' && Number.isFinite(course.gradePoints)) {
    return { points: course.gradePoints, letter: bandForPoints(course.gradePoints, scale).letter, source: 'set' }
  }
  const { percent } = courseGrade(items)
  if (percent === null) return null
  const band = bandForPercent(percent, scale)
  return { points: band.points, letter: band.letter, source: 'scores' }
}

export interface Gpa {
  gpa: number | null
  credits: number
  courses: number
}

/** GPA = Σ(points × credits) / Σ credits, over courses that have both credits and a grade. */
export function gpa(entries: { credits?: number; points: number | null | undefined }[]): Gpa {
  let sum = 0
  let credits = 0
  let courses = 0
  for (const e of entries) {
    if (!e.credits || e.credits <= 0 || typeof e.points !== 'number') continue
    sum += e.points * e.credits
    credits += e.credits
    courses++
  }
  return { gpa: credits > 0 ? Math.round((sum / credits) * 100) / 100 : null, credits, courses }
}

/**
 * Reads a score typed as a percentage ("85", "85%", "92.5") or as marks ("18/20",
 * "18 / 20"). Returns undefined when blank or not understood.
 */
export function parseScore(text: string): number | undefined {
  const s = normalizeDigits(text).replace(/٪/g, '%').trim().replace(',', '.')
  if (!s) return undefined
  const frac = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(s)
  if (frac) {
    const [got, outOf] = [Number(frac[1]), Number(frac[2])]
    return outOf > 0 ? clean((got / outOf) * 100) : undefined
  }
  const pct = /^(\d+(?:\.\d+)?)\s*%?$/.exec(s)
  return pct ? Number(pct[1]) : undefined
}

/* ---------- What do I need? ---------- */

/** Which targets "What do I need?" lists: letter grades, UK degree classes, or your own percentages. */
export type TargetSet = 'letters' | 'classes' | 'custom'

export interface Target {
  label: string
  /** Lowest percentage that counts. */
  percent: number
  /** Grade points for a letter target. */
  points?: number
}

export const UK_CLASSES: Target[] = [
  { label: msg('First'), percent: 70 },
  { label: '2:1', percent: 60 },
  { label: '2:2', percent: 50 },
  { label: msg('Third'), percent: 40 },
]

export const DEFAULT_CUSTOM_TARGETS = [70, 60, 50]

/** The targets to show, highest first. */
export function targetsFor(set: TargetSet, scale: GpaScale, custom: number[] = DEFAULT_CUSTOM_TARGETS): Target[] {
  if (set === 'classes') return UK_CLASSES
  if (set === 'custom') {
    const list = [...new Set(custom.filter((n) => Number.isFinite(n) && n > 0 && n <= 100).map(clean))].sort((a, b) => b - a)
    return list.map((n) => ({ label: `${n}%`, percent: n }))
  }
  return SCALES[scale].filter((b) => Number.isFinite(b.min)).map((b) => ({ label: b.letter, percent: b.min, points: b.points }))
}

/** Reads "70, 60 50%" -> [70, 60, 50] */
export function parseTargets(text: string): number[] {
  // A comma is a decimal mark only before a single digit ("62,5"); "70,60" is two targets.
  return (normalizeDigits(text).match(/\d+(?:\.\d+|,\d(?!\d))?/g) ?? []).map((n) => Number(n.replace(',', '.'))).filter((n) => n > 0 && n <= 100)
}

/**
 * - secured: you get it even with 0 on everything left
 * - needed: `score` is the average you need on the rest
 * - unreachable: you'd need over 100%
 * - met / missed: nothing left to grade
 */
export type NeedStatus = 'secured' | 'needed' | 'unreachable' | 'met' | 'missed'

export interface NeedRow extends Target {
  status: NeedStatus
  /** Average needed on the rest (status 'needed'), rounded up to 0.1. */
  score?: number
}

export function whatDoINeed(items: Item[], targets: Target[]): { remaining: number; rows: NeedRow[] } {
  const { percent } = courseGrade(items)
  // Set even with no targets, so ungraded work isn't reported as "everything's graded".
  let remaining = neededForTarget(items, 0)?.remaining ?? 0
  const rows = targets.map((t): NeedRow => {
    const need = neededForTarget(items, t.percent)
    if (!need) return { ...t, status: percent !== null && percent >= t.percent ? 'met' : 'missed' }
    remaining = need.remaining
    if (need.score <= 0) return { ...t, status: 'secured' }
    if (need.score > 100) return { ...t, status: 'unreachable' }
    return { ...t, status: 'needed', score: Math.ceil(clean(need.score) * 10) / 10 }
  })
  return { remaining, rows }
}

/** The weight still unused, for a new assessment (without float noise like 14.299999999999997). */
export function weightLeft(items: Item[]): number {
  return clean(100 - courseGrade(items).totalWeight)
}

/** Is everything in this course graded (nothing left that could change the grade)? */
export function fullyGraded(items: Item[]): boolean {
  return items.length > 0 && neededForTarget(items, 0) === null
}

/** One course's part in a GPA: credits and, if its grade is settled, its points. */
export interface GpaCourse {
  credits?: number
  /** Points when the final grade is known (set by hand, or everything graded); null while there's work left. */
  fixed: number | null
}

export interface GpaTargetResult {
  /**
   * secured: even the lowest grade in every open course gets there; needed: see `band`;
   * met / missed: no open courses left; none: no courses with credits.
   */
  status: 'secured' | 'needed' | 'unreachable' | 'met' | 'missed' | 'none'
  /** Average grade points needed across the open courses. */
  average?: number
  /** The lowest band that, in every open course, gets there. */
  band?: GradeBand
  openCourses: number
  openCredits: number
}

/** What average you need across the courses still going to finish the term on a `target` GPA. */
export function gpaTarget(courses: GpaCourse[], target: number, scale: GpaScale): GpaTargetResult {
  let fixedSum = 0
  let fixedCredits = 0
  let openCredits = 0
  let openCourses = 0
  for (const c of courses) {
    if (!c.credits || c.credits <= 0) continue
    if (c.fixed === null) {
      openCredits += c.credits
      openCourses++
    } else {
      fixedSum += c.fixed * c.credits
      fixedCredits += c.credits
    }
  }
  if (openCredits === 0) {
    if (fixedCredits === 0) return { status: 'none', openCourses, openCredits }
    return { status: clean(fixedSum / fixedCredits) >= target ? 'met' : 'missed', openCourses, openCredits }
  }
  const average = clean((target * (fixedCredits + openCredits) - fixedSum) / openCredits)
  const bands = SCALES[scale]
  const rounded = Math.round(average * 100) / 100
  if (average <= bands[bands.length - 1].points) return { status: 'secured', average: rounded, openCourses, openCredits }
  if (average > bands[0].points) return { status: 'unreachable', average: rounded, openCourses, openCredits }
  const band = [...bands].reverse().find((b) => b.points >= average)!
  return { status: 'needed', average: rounded, band, openCourses, openCredits }
}
