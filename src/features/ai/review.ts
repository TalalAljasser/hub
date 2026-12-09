import { addDays, format, getDay } from 'date-fns'
import { fromKey, toKey } from '../../lib/dates'
import { privateId } from '../../lib/privateId'
import type { Review } from '../../types'

/**
 * The weekly review: which week (Monday to Sunday) to review, and Claude's answer as
 * what's saved in db.reviews (one per week, id '#rv-' + Monday).
 */

/** Monday of the week `d` falls in. */
export function mondayOf(d: Date): string {
  const back = (getDay(d) + 6) % 7
  return toKey(addDays(d, -back))
}

/** From Friday the week under way; Monday to Thursday, the week before. */
export function weekToReview(now: Date): string {
  const day = getDay(now)
  const thisWeek = mondayOf(now)
  return day === 5 || day === 6 || day === 0 ? thisWeek : toKey(addDays(fromKey(thisWeek), -7))
}

/** One review per week; private (see lib/privateId.ts). */
export const reviewId = (monday: string) => privateId(`rv-${monday}`)

export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => toKey(addDays(fromKey(monday), i)))
}

/** "30 Nov – 6 Dec 2026" */
export function weekLabel(monday: string): string {
  const start = fromKey(monday)
  const end = addDays(start, 6)
  const sameMonth = start.getMonth() === end.getMonth()
  return `${format(start, sameMonth ? 'd' : 'd MMM')} – ${format(end, 'd MMM yyyy')}`
}

export function shiftWeek(monday: string, weeks: number): string {
  return toKey(addDays(fromKey(monday), weeks * 7))
}

export interface ReviewDraft {
  summary: string
  wins: string[]
  patterns: string[]
  focus: string[]
}

export const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '2 to 3 sentences on the week' },
    wins: { type: 'array', items: { type: 'string' } },
    patterns: { type: 'array', items: { type: 'string' } },
    focus: { type: 'array', items: { type: 'string' }, description: 'Exactly 3 focus points for next week' },
  },
  required: ['summary', 'wins', 'patterns', 'focus'],
  additionalProperties: false,
} as const

const lines = (v: unknown, max: number): string[] =>
  (Array.isArray(v) ? v : [])
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.replace(/^[\s•\-*\d.)]+/, '').replace(/\s+/g, ' ').trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, max)

export function parseReview(raw: unknown): ReviewDraft {
  const o = (raw ?? {}) as Record<string, unknown>
  return {
    summary: typeof o.summary === 'string' ? o.summary.replace(/\s+/g, ' ').trim().slice(0, 1200) : '',
    wins: lines(o.wins, 5),
    patterns: lines(o.patterns, 4),
    focus: lines(o.focus, 3),
  }
}

/** Stored text: the summary, then the patterns, one per line. */
export function toStored(d: ReviewDraft): Pick<Review, 'text' | 'wins' | 'next'> {
  return {
    text: [d.summary, ...d.patterns.map((p) => `• ${p}`)].filter(Boolean).join('\n'),
    wins: d.wins.join('\n'),
    next: d.focus.join('\n'),
  }
}

export function fromStored(r: Pick<Review, 'text' | 'wins' | 'next'>): ReviewDraft {
  const [summary = '', ...rest] = r.text.split('\n')
  return {
    summary,
    patterns: rest.map((l) => l.replace(/^•\s*/, '').trim()).filter(Boolean),
    wins: (r.wins ?? '').split('\n').filter(Boolean),
    focus: (r.next ?? '').split('\n').filter(Boolean),
  }
}
