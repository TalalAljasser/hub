import { t } from '../../i18n'
import type { CalEvent } from '../../types'

/**
 * Plan my day: the free gaps between fixed things (events, classes, prayers) and
 * checking Claude's plan fits them. Times are minutes since midnight.
 */

export interface Span {
  start: number
  end: number
}

export interface Busy extends Span {
  label: string
  kind: 'event' | 'prayer' | 'task'
  /** Planned tasks: the task's ref */
  ref?: string
}

export interface PlannedBlock extends Span {
  /** The task's ref (t1, t2…) */
  ref: string
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/

/** 'HH:mm' -> minutes, or null when it isn't a time. */
export function toMinutes(t: unknown): number | null {
  if (typeof t !== 'string') return null
  const m = TIME.exec(t.trim())
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/** minutes -> 'HH:mm' (clamped to the day). */
export function hhmm(min: number): string {
  const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(min)))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** When a timed event frees today, in minutes: midnight for one running past it ("7pm–00:30"). */
export function busyUntil(e: Pick<CalEvent, 'date' | 'end' | 'endDate'>, start: number): number {
  const end = toMinutes(e.end)
  if (end !== null && (end < start || (!!e.endDate && e.endDate > e.date))) return 24 * 60
  return Math.max(end ?? start + 60, start + 15)
}

/** The next quarter hour at or after `min`. */
export function roundUp(min: number, step = 15): number {
  return Math.ceil(min / step) * step
}

/** Gaps of at least `minLen` minutes between `dayStart` and `dayEnd` that nothing busy covers. */
export function freeGaps(busy: Span[], dayStart: number, dayEnd: number, minLen = 15): Span[] {
  const sorted = busy
    .filter((b) => b.end > dayStart && b.start < dayEnd && b.end > b.start)
    .sort((a, b) => a.start - b.start)
  const gaps: Span[] = []
  let at = dayStart
  for (const b of sorted) {
    if (b.start > at && b.start - at >= minLen) gaps.push({ start: at, end: Math.min(b.start, dayEnd) })
    at = Math.max(at, b.end)
    if (at >= dayEnd) break
  }
  if (dayEnd - at >= minLen) gaps.push({ start: at, end: dayEnd })
  return gaps
}

/**
 * Claude's proposed blocks, kept only where they fit: a known task, used once, starting
 * inside a free gap, cut at the gap's end and at the next block, at least `minLen` long.
 */
export function fitPlan(raw: unknown, gaps: Span[], refs: Set<string>, minLen = 10): PlannedBlock[] {
  if (!Array.isArray(raw)) return []
  const proposed = raw
    .map((b) => {
      const o = (b ?? {}) as { task?: unknown; start?: unknown; minutes?: unknown }
      const start = toMinutes(o.start)
      const minutes = typeof o.minutes === 'number' && Number.isFinite(o.minutes) ? Math.round(o.minutes) : 0
      return typeof o.task === 'string' && start !== null && minutes > 0 ? { ref: o.task.trim(), start, minutes: Math.min(minutes, 240) } : null
    })
    .filter((b): b is { ref: string; start: number; minutes: number } => !!b && refs.has(b.ref))
    .sort((a, b) => a.start - b.start)
  const out: PlannedBlock[] = []
  const used = new Set<string>()
  for (const p of proposed) {
    if (used.has(p.ref)) continue
    const gap = gaps.find((g) => p.start >= g.start && p.start < g.end)
    if (!gap) continue
    const prevEnd = out.length ? out[out.length - 1].end : -1
    const start = Math.max(p.start, prevEnd)
    const end = Math.min(start + p.minutes, gap.end)
    if (start >= gap.end || end - start < minLen) continue
    out.push({ ref: p.ref, start, end })
    used.add(p.ref)
  }
  return out
}

/** Fixed things and planned tasks together, in time order, for the timeline. */
export function timeline(busy: Busy[], planned: (PlannedBlock & { label: string })[]): Busy[] {
  return [...busy, ...planned.map((p) => ({ start: p.start, end: p.end, label: p.label, kind: 'task' as const, ref: p.ref }))].sort(
    (a, b) => a.start - b.start || (a.kind === 'task' ? 1 : 0) - (b.kind === 'task' ? 1 : 0),
  )
}

/** "1h 30m", "45 min" */
export function lengthWords(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (!h) return t('{minutes} min', { minutes: m })
  return m ? t('{h}h {m}m', { h, m }) : t('{h}h', { h })
}
