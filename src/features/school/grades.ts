import type { Assessment, Course } from '../../types'

/** GPA out of 4.0 or 5.0. */
export type GpaScale = 4 | 5

export interface GpaPref {
  scale: GpaScale
  /** Goal percentage per course id, for the "needed on the rest" helper. */
  goals?: Record<string, number>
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
  const t = text.trim().replace(',', '.')
  if (!t) return undefined
  const frac = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(t)
  if (frac) {
    const [got, outOf] = [Number(frac[1]), Number(frac[2])]
    return outOf > 0 ? clean((got / outOf) * 100) : undefined
  }
  const pct = /^(\d+(?:\.\d+)?)\s*%?$/.exec(t)
  return pct ? Number(pct[1]) : undefined
}
