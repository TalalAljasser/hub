import { addDays, addWeeks, startOfWeek, subDays } from 'date-fns'
import { formatNumber, t } from '../../i18n'
import { fromKey, toKey } from '../../lib/dates'
import type { StudySession } from '../../types'
import { weekStart as firstDayOfWeek } from '../../lib/dates'

/** Per-device setting key for the running focus timer. */
export const TIMER_KEY = 'study-timer'

/**
 * The focus timer, saved on the device so it keeps going with the app closed:
 * time left is always worked out from the clock.
 */
export interface StudyTimer {
  /** When counting (re)started, ms; moved forward by pauses. 0 = no timer. */
  start: number
  durationMs: number
  /** Set while paused. */
  pausedAt: number | null
  courseId: string | null
  /** When the session first began (saved with the StudySession). */
  startedAt: number
  /** Whether a "done" notification was scheduled; false when reminders are off; null = not known yet. */
  notify: boolean | null
}

export const IDLE_TIMER: StudyTimer = { start: 0, durationMs: 0, pausedAt: null, courseId: null, startedAt: 0, notify: null }

export type TimerStatus = 'idle' | 'running' | 'paused' | 'done'

export interface TimerState {
  status: TimerStatus
  elapsedMs: number
  remainingMs: number
  /** 0..1 */
  progress: number
}

export function timerState(t: StudyTimer, nowMs: number): TimerState {
  if (!t.start || t.durationMs <= 0) return { status: 'idle', elapsedMs: 0, remainingMs: 0, progress: 0 }
  const elapsed = Math.max(0, Math.min((t.pausedAt ?? nowMs) - t.start, t.durationMs))
  const remaining = t.durationMs - elapsed
  const status: TimerStatus = remaining <= 0 ? 'done' : t.pausedAt ? 'paused' : 'running'
  return { status, elapsedMs: elapsed, remainingMs: remaining, progress: elapsed / t.durationMs }
}

export function startTimer(minutes: number, courseId: string | null, nowMs: number): StudyTimer {
  return { start: nowMs, durationMs: Math.round(minutes * 60_000), pausedAt: null, courseId, startedAt: nowMs, notify: null }
}

export function pauseTimer(t: StudyTimer, nowMs: number): StudyTimer {
  return t.start && !t.pausedAt ? { ...t, pausedAt: nowMs } : t
}

/** Picks up where it left off: the paused time doesn't count. */
export function resumeTimer(t: StudyTimer, nowMs: number): StudyTimer {
  return t.start && t.pausedAt ? { ...t, start: t.start + (nowMs - t.pausedAt), pausedAt: null } : t
}

/** When the timer will ring, or null when it isn't counting down. */
export function endsAt(t: StudyTimer): number | null {
  return t.start && !t.pausedAt ? t.start + t.durationMs : null
}

/** Minutes to save when a session ends or is stopped; 0 = too short to keep (under a minute). */
export function minutesToSave(t: StudyTimer, nowMs: number): number {
  const { elapsedMs } = timerState(t, nowMs)
  return elapsedMs < 60_000 ? 0 : Math.round(elapsedMs / 60_000)
}

export interface StudyStats {
  today: number
  week: number
  /** This week's minutes per course (null = no course), most first. */
  byCourse: { courseId: string | null; minutes: number }[]
}

export function studyStats(sessions: Pick<StudySession, 'start' | 'minutes' | 'courseId'>[], now: Date): StudyStats {
  const today = toKey(now)
  const weekStart = startOfWeek(now, { weekStartsOn: firstDayOfWeek() }).getTime()
  let todayMin = 0
  let week = 0
  const per = new Map<string | null, number>()
  for (const s of sessions) {
    if (toKey(new Date(s.start)) === today) todayMin += s.minutes
    if (s.start >= weekStart && s.start <= now.getTime()) {
      week += s.minutes
      const k = s.courseId ?? null
      per.set(k, (per.get(k) ?? 0) + s.minutes)
    }
  }
  const byCourse = [...per.entries()].map(([courseId, minutes]) => ({ courseId, minutes })).sort((a, b) => b.minutes - a.minutes)
  return { today: todayMin, week, byCourse }
}

export interface WeekTotal {
  /** The week's first day, yyyy-MM-dd */
  start: string
  minutes: number
  /** Minutes per course (null = no course), most first. */
  byCourse: { courseId: string | null; minutes: number }[]
}

/** Sessions of deleted courses counted as "no course", so they share one row. The saved ones keep their link. */
export function withoutDeletedCourses<T extends Pick<StudySession, 'courseId'>>(sessions: T[], courses: { has(id: string): boolean }): T[] {
  return sessions.map((s) => (s.courseId && !courses.has(s.courseId) ? { ...s, courseId: undefined } : s))
}

/** Focus minutes per week (and per course) for the last `weeks` weeks, oldest first, this week last. */
export function weeklyTotals(sessions: Pick<StudySession, 'start' | 'minutes' | 'courseId'>[], now: Date, weeks = 8): WeekTotal[] {
  const thisWeek = startOfWeek(now, { weekStartsOn: firstDayOfWeek() })
  const starts = Array.from({ length: weeks }, (_, i) => addWeeks(thisWeek, i - weeks + 1))
  const out = starts.map((d) => ({ start: toKey(d), at: d.getTime(), minutes: 0, per: new Map<string | null, number>() }))
  const end = addWeeks(thisWeek, 1).getTime()
  for (const s of sessions) {
    if (s.start < out[0].at || s.start >= end || !(s.minutes > 0)) continue
    let i = out.length - 1
    while (i > 0 && s.start < out[i].at) i--
    const w = out[i]
    w.minutes += s.minutes
    const k = s.courseId ?? null
    w.per.set(k, (w.per.get(k) ?? 0) + s.minutes)
  }
  return out.map((w) => ({
    start: w.start,
    minutes: w.minutes,
    byCourse: [...w.per.entries()].map(([courseId, minutes]) => ({ courseId, minutes })).sort((a, b) => b.minutes - a.minutes),
  }))
}

export interface Streak {
  /** Days in a row with some focus time, up to today (or yesterday, if nothing yet today). */
  current: number
  best: number
  studiedToday: boolean
}

export function studyStreak(sessions: Pick<StudySession, 'start' | 'minutes'>[], now: Date): Streak {
  const days = new Set(sessions.filter((s) => s.minutes > 0).map((s) => toKey(new Date(s.start))))
  const today = toKey(now)
  const studiedToday = days.has(today)
  let current = 0
  for (let d = studiedToday ? now : subDays(now, 1); days.has(toKey(d)); d = subDays(d, 1)) current++
  let best = 0
  for (const key of days) {
    // Only count from the first day of each run.
    if (days.has(toKey(subDays(fromKey(key), 1)))) continue
    let n = 0
    for (let d = fromKey(key); days.has(toKey(d)); d = addDays(d, 1)) n++
    best = Math.max(best, n)
  }
  return { current, best: Math.max(best, current), studiedToday }
}

/** 90 -> "1h 30m", 45 -> "45m", 120 -> "2h". */
export function formatMinutes(min: number): string {
  const m = Math.max(0, Math.round(min))
  const h = Math.floor(m / 60)
  if (h === 0) return t('{m}m', { m })
  return m % 60 ? t('{h}h {m}m', { h, m: m % 60 }) : t('{h}h', { h })
}

/** Time left on the clock face: "24:59", "1:02:03". Rounds up so a fresh timer shows "25:00". */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const two = (n: number) => formatNumber(n, { minimumIntegerDigits: 2 })
  return h > 0 ? `${formatNumber(h)}:${two(m)}:${two(s)}` : `${formatNumber(m)}:${two(s)}`
}
