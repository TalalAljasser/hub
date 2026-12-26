/**
 * The recovery coach: plain advice for the day from Whoop's numbers. The rules:
 *
 * 1. Start from recovery: 67%+ push, 50–66% normal, 34–49% normal, 20–33% easy, under 20% rest.
 * 2. Compared with your usual (the median of the last few weeks, once there are 4+ days):
 *    HRV 20% or more below, or resting heart rate 5+ bpm above, takes it down a step (once).
 * 3. Sleep: 1.5 h+ short of your need turns a push day into a normal one; at 34–49% recovery,
 *    1 h+ short makes it easy.
 * 4. Strain already done today: past the day's limit (push 18, normal 14, easy 10, rest 7), you're done.
 * 5. Bed earlier tonight: the sleep you were short (rounded up to 15 min, up to 1½ h) when it's
 *    30 min or more; at least 30 min on an easy or rest day.
 */

import { formatNumber, msg, t } from '../../i18n'
import { dayKeyOf } from '../../lib/dates'
import type { WhoopSummary } from '../../lib/whoop'
import { formatPercent } from './format'
import { formatHours } from './recovery'

export type CoachLevel = 'push' | 'normal' | 'easy' | 'rest'

export interface CoachInput {
  /** 0–100 */
  recovery: number
  hrv?: number
  rhr?: number
  sleepHours?: number
  needHours?: number
  /** Strain so far today (0–21). */
  strain?: number
  /** Your usual values (see baselineOf). */
  usual?: { hrv?: number; rhr?: number }
}

export interface CoachAdvice {
  level: CoachLevel
  headline: string
  /** What to do, then why. */
  points: string[]
  /** Go to bed this many minutes earlier tonight (0 = as usual). */
  bedEarlier: number
  /** Hours short of last night's need. */
  sleepDebt: number
}

const ORDER: CoachLevel[] = ['push', 'normal', 'easy', 'rest']
const down = (l: CoachLevel): CoachLevel => ORDER[Math.min(ORDER.length - 1, ORDER.indexOf(l) + 1)]

export const STRAIN_LIMIT: Record<CoachLevel, number> = { push: 18, normal: 14, easy: 10, rest: 7 }

export const HEADLINE: Record<CoachLevel, string> = {
  push: msg('A good day to push'),
  normal: msg('Train as planned'),
  easy: msg('Keep it light today'),
  rest: msg('Take a rest day'),
}

const WHAT: Record<CoachLevel, string> = {
  push: msg('Go for a hard session or a personal best.'),
  normal: msg('A normal workout is fine. Don’t chase records.'),
  easy: msg('Easy cardio, mobility or technique work. Skip the heavy lifts.'),
  rest: msg('Walk, stretch, drink water and let your body catch up.'),
}

export function coach(i: CoachInput): CoachAdvice {
  const r = Math.round(i.recovery)
  let level: CoachLevel = r >= 67 ? 'push' : r >= 34 ? 'normal' : r >= 20 ? 'easy' : 'rest'
  const percent = formatPercent(r / 100)
  const why: string[] = [
    r >= 67
      ? t('Recovery is {percent}, in the green.', { percent })
      : r >= 34
        ? t('Recovery is {percent}, in the yellow.', { percent })
        : t('Recovery is {percent}, in the red.', { percent }),
  ]

  const flags: string[] = []
  if (i.hrv && i.usual?.hrv && i.hrv <= i.usual.hrv * 0.8) flags.push(t('HRV is well below your usual ({hrv} vs {usual} ms).', { hrv: Math.round(i.hrv), usual: Math.round(i.usual.hrv) }))
  if (i.rhr && i.usual?.rhr && i.rhr >= i.usual.rhr + 5)
    flags.push(
      t('Resting heart rate is up ({rhr} vs your usual {usual} bpm): stress, alcohol, a late meal or a bug can do that.', {
        rhr: Math.round(i.rhr),
        usual: Math.round(i.usual.rhr),
      }),
    )
  if (flags.length) {
    level = down(level)
    why.push(...flags)
  }

  const debt = i.sleepHours !== undefined && i.needHours ? Math.max(0, Math.round((i.needHours - i.sleepHours) * 100) / 100) : 0
  if (debt >= 1.5 && level === 'push') {
    level = 'normal'
    why.push(t('You slept {time} less than you needed, so don’t go all out.', { time: formatHours(debt) }))
  } else if (debt >= 1 && level === 'normal' && r < 50) {
    level = 'easy'
    why.push(t('You slept {time} less than you needed.', { time: formatHours(debt) }))
  } else if (debt >= 0.5) {
    why.push(t('You slept {time} less than you needed.', { time: formatHours(debt) }))
  }

  const points = [t(WHAT[level]), ...why]
  if (i.strain !== undefined && i.strain >= STRAIN_LIMIT[level]) {
    const strain = formatNumber(i.strain, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    points.unshift(t('You’ve already reached a strain of {strain}: that’s enough for today.', { strain }))
  }

  let bedEarlier = debt >= 0.5 ? Math.min(90, Math.ceil((debt * 60) / 15) * 15) : 0
  if (level === 'easy' || level === 'rest') bedEarlier = Math.max(bedEarlier, 30)
  return { level, headline: t(HEADLINE[level]), points, bedEarlier, sleepDebt: debt }
}

/* ---------- Your usual numbers ---------- */

export interface WhoopDay {
  /** yyyy-MM-dd */
  date: string
  recovery: number
  hrv: number
  rhr: number
}

/** Keeps one entry per day (the newest wins), the latest `keep` days, oldest first. */
export function addToHistory(history: WhoopDay[], day: WhoopDay, keep = 60): WhoopDay[] {
  return [...history.filter((d) => d.date !== day.date), day].sort((a, b) => a.date.localeCompare(b.date)).slice(-keep)
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Your usual HRV and resting heart rate: the median of up to 30 days before `today` (needs 4+). */
export function baselineOf(history: WhoopDay[], today: string): { hrv?: number; rhr?: number } | undefined {
  const before = history.filter((d) => d.date < today).slice(-30)
  if (before.length < 4) return undefined
  const hrv = before.map((d) => d.hrv).filter((n) => n > 0)
  const rhr = before.map((d) => d.rhr).filter((n) => n > 0)
  return { hrv: hrv.length >= 4 ? median(hrv) : undefined, rhr: rhr.length >= 4 ? median(rhr) : undefined }
}

/** What the coach goes on for `today`, or null without today's recovery. */
export function coachInput(data: WhoopSummary, history: WhoopDay[], today: string): CoachInput | null {
  const r = data.recovery
  if (!data.connected || !r || dayKeyOf(r.date) !== today) return null
  const sleepToday = data.sleep && dayKeyOf(data.sleep.date) === today ? data.sleep : undefined
  return {
    recovery: r.score,
    hrv: r.hrv,
    rhr: r.rhr,
    sleepHours: sleepToday?.hours,
    needHours: sleepToday?.needHours,
    // The current cycle began when you fell asleep, often before midnight: with today's recovery it is today's.
    strain: data.strain?.score,
    usual: baselineOf(history, today),
  }
}
