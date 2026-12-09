import { addDays } from 'date-fns'
import { t, tn } from '../../i18n'
import type { Route } from '../../lib/hooks'
import { toKey } from '../../lib/dates'
import type { CalEvent, ColorName, Exam, Task } from '../../types'
import { inToday, isLate, showDay } from '../tasks/logic'
import { defaultFmt, hhmmToMin, inWords, minToHhmm, minutesOf, pastDayWords, type TimeFmt } from './time'

/**
 * The Now card: what matters this minute. Everything that could matter becomes a
 * candidate with a score; the best one is the headline (with one line of detail) and
 * the next best, if it's worth knowing, a second small line. Calm on purpose: never
 * more than a headline and two lines.
 */

export type NowKind = 'live' | 'soon' | 'prayer' | 'exam' | 'routine' | 'task' | 'free' | 'clear'

export type NowTarget = { route: Exclude<Route, 'home'>; params?: Record<string, string> } | { sheet: 'routine'; id: string }

export interface NowView {
  kind: NowKind
  headline: string
  line1?: string
  line2?: string
  color?: ColorName
  target: NowTarget
}

export interface NowRoutine {
  id: string
  name: string
  done: number
  total: number
  color: ColorName
}

export interface NowInput {
  now: Date
  /** Today's events (eventsOn), calendar links and classes included. */
  today: CalEvent[]
  /** Tomorrow's events, for "nothing else today" */
  tomorrow: CalEvent[]
  /** Open tasks (any due date); filtered to what's due here. */
  tasks: Task[]
  /** Today's exams */
  exams: Exam[]
  /** The next prayer, when faith features are on */
  nextPrayer?: { name: string; time: Date } | null
  /** The routine that's due now and not finished */
  routine?: NowRoutine | null
  /** Course id -> room, for classes without a location */
  rooms?: Record<string, string>
  fmt?: TimeFmt
}

interface Candidate {
  kind: NowKind
  score: number
  headline: string
  line1?: string
  /** How it reads as someone else's second line */
  short: string
  color?: ColorName
  target: NowTarget
}

/** How close a prayer has to be before it takes over the card. */
export const PRAYER_WINDOW = 30
/** How close an event has to be to count as "soon". */
export const SOON_WINDOW = 60

const join = (parts: (string | undefined | false)[]) => parts.filter(Boolean).join(' · ')

/**
 * Open tasks for today (inToday: steps and ones snoozed past today stay out; one whose
 * snooze ends today is back): overdue first, then timed, then by priority.
 */
export function todaysTasks(tasks: Task[], today: string): Task[] {
  return tasks
    .filter((t) => inToday(t, today))
    .sort((a, b) => {
      const ad = showDay(a)!
      const bd = showDay(b)!
      if (ad !== bd) return ad < bd ? -1 : 1
      const at = a.dueTime ?? '99:99'
      const bt = b.dueTime ?? '99:99'
      if (at !== bt) return at < bt ? -1 : 1
      if (a.priority !== b.priority) return b.priority - a.priority
      return a.createdAt - b.createdAt
    })
}

export function buildNow(input: NowInput): NowView {
  const { now } = input
  const fmt = input.fmt ?? defaultFmt
  const todayKey = toKey(now)
  const mins = minutesOf(now)
  const cal = (d: string): NowTarget => ({ route: 'calendar', params: { d } })
  const place = (e: CalEvent) => e.location?.trim() || (e.courseId ? input.rooms?.[e.courseId] : '') || ''
  const color = (e: CalEvent) => e.color as ColorName
  const cands: Candidate[] = []

  const timed = input.today
    .filter((e) => e.start && Number.isFinite(hhmmToMin(e.start)))
    .map((e) => {
      const start = hhmmToMin(e.start!)
      const endRaw = e.end ? hhmmToMin(e.end) : NaN
      // Runs past midnight ("10pm–1am"): it's on for the rest of today.
      const overnight = Number.isFinite(endRaw) && (endRaw < start || (!!e.endDate && e.endDate > e.date))
      const end = overnight ? 24 * 60 : Number.isFinite(endRaw) && endRaw > start ? endRaw : start + 60
      return { e, start, end, until: overnight ? e.end! : minToHhmm(end) }
    })
    .sort((a, b) => a.start - b.start)

  // Happening now: the one that started most recently.
  const live = timed.filter((t) => t.start <= mins && mins < t.end).pop()
  if (live) {
    cands.push({
      kind: 'live',
      score: 100,
      headline: live.e.title,
      line1: join([t('Now until {time}', { time: fmt(live.until) }), place(live.e)]),
      short: t('Now: {title}', { title: live.e.title }),
      color: color(live.e),
      target: cal(todayKey),
    })
  }

  // The next event today.
  const next = timed.find((t) => t.start > mins)
  if (next) {
    const gap = next.start - mins
    if (gap <= SOON_WINDOW) {
      cands.push({
        kind: 'soon',
        score: 85 - gap / 1000,
        headline: t('{title} {when}', { title: next.e.title, when: inWords(gap) }),
        line1: join([fmt(next.e.start!), place(next.e)]),
        short: t('{title} {when}', { title: next.e.title, when: inWords(gap) }),
        color: color(next.e),
        target: cal(todayKey),
      })
    } else if (!live) {
      cands.push({
        kind: 'free',
        score: 40,
        headline: t('Free until {time}', { time: fmt(next.e.start!) }),
        line1: join([t('Then {title}', { title: next.e.title }), place(next.e)]),
        short: t('Free until {time}', { time: fmt(next.e.start!) }),
        target: cal(todayKey),
      })
    } else {
      cands.push({ kind: 'soon', score: 30, headline: next.e.title, short: t('Then {title} at {time}', { title: next.e.title, time: fmt(next.e.start!) }), color: color(next.e), target: cal(todayKey) })
    }
  }

  // The next prayer, when it's close.
  if (input.nextPrayer) {
    const gap = (input.nextPrayer.time.getTime() - now.getTime()) / 60000
    if (gap >= 0 && gap <= PRAYER_WINDOW) {
      const at = fmt(minToHhmm(minutesOf(input.nextPrayer.time)))
      cands.push({
        kind: 'prayer',
        // Just ahead of an event that's equally close: the prayer is the one to plan around.
        score: 85.0005 - gap / 1000,
        headline: t('{title} {when}', { title: input.nextPrayer.name, when: inWords(gap) }),
        line1: at,
        short: t('{title} at {time}', { title: input.nextPrayer.name, time: at }),
        color: 'violet',
        target: { route: 'prayer' },
      })
    }
  }

  // Exams today.
  for (const x of input.exams) {
    const room = x.room?.trim()
    const target: NowTarget = { route: 'school', params: { tab: 'exams' } }
    if (x.time && Number.isFinite(hhmmToMin(x.time))) {
      const gap = hhmmToMin(x.time) - mins
      if (gap < -180) continue
      if (gap <= 0) {
        cands.push({
          kind: 'exam',
          score: 95,
          headline: t('Exam: {title}', { title: x.title }),
          line1: join([t('Started at {time}', { time: fmt(x.time) }), room]),
          short: t('Exam: {title}', { title: x.title }),
          color: 'rose',
          target,
        })
      } else {
        cands.push({
          kind: 'exam',
          score: gap <= 180 ? 88 : 65,
          headline: t('Exam today: {title}', { title: x.title }),
          line1: join([`${fmt(x.time)} (${inWords(gap)})`, room]),
          short: t('Exam at {time}', { time: fmt(x.time) }),
          color: 'rose',
          target,
        })
      }
    } else if (mins < 18 * 60) {
      cands.push({ kind: 'exam', score: 65, headline: t('Exam today: {title}', { title: x.title }), line1: room || t('Good luck!'), short: t('Exam today: {title}', { title: x.title }), color: 'rose', target })
    }
  }

  // A routine that's due now.
  const r = input.routine
  if (r && r.total > 0 && r.done < r.total) {
    cands.push({
      kind: 'routine',
      score: 70,
      headline: r.name,
      line1: r.done > 0 ? t('{done} of {total} done · tap to carry on', { done: r.done, total: r.total }) : tn(r.total, '{n} step · tap to start', '{n} steps · tap to start'),
      short: t('{name} not done yet', { name: r.name }),
      color: r.color,
      target: { sheet: 'routine', id: r.id },
    })
  }

  // The top task.
  const due = todaysTasks(input.tasks, todayKey)
  if (due.length > 0) {
    const top = due[0]
    const more = due.length - 1
    let score = 60
    let line: string
    if (isLate(top, todayKey)) {
      score = 62
      line = t('Overdue · was due {when}', { when: pastDayWords(top.due!, now) })
    } else if (top.dueTime && Number.isFinite(hhmmToMin(top.dueTime))) {
      const gap = hhmmToMin(top.dueTime) - mins
      line = gap < 0 ? t('Was due at {time}', { time: fmt(top.dueTime) }) : t('Due {time}', { time: fmt(top.dueTime) })
      if (gap >= 0 && gap <= 120) score = 75
    } else {
      line = t('Due today')
    }
    if (more > 0) line = tn(more, '{line} · {n} more', '{line} · {n} more', { line })
    cands.push({
      kind: 'task',
      score,
      headline: top.title,
      line1: line,
      short: due.length === 1 ? t('To do: {title}', { title: top.title }) : tn(due.length, '{n} task to do today', '{n} tasks to do today'),
      target: { route: 'tasks' },
    })
  }

  // Nothing else: say so, and what tomorrow starts with.
  const tomorrowKey = toKey(addDays(now, 1))
  const first = input.tomorrow.find((e) => e.start) ?? input.tomorrow[0]
  const late = mins >= 17 * 60
  cands.push({
    kind: 'clear',
    score: 10,
    headline: input.today.length > 0 || late ? t('Nothing else today') : t('A clear day'),
    line1: first
      ? first.start
        ? t('Tomorrow: {title} at {time}', { title: first.title, time: fmt(first.start) })
        : t('Tomorrow: {title}', { title: first.title })
      : late
        ? t('Time to rest.')
        : t('Nothing on the calendar or due today.'),
    short: t('Nothing else today'),
    target: first ? cal(tomorrowKey) : cal(todayKey),
  })

  cands.sort((a, b) => b.score - a.score)
  const head = cands[0]
  const second = cands.find((c) => c !== head && c.kind !== head.kind && c.kind !== 'clear' && c.score >= 25)
  return { kind: head.kind, headline: head.headline, line1: head.line1, line2: second?.short, color: head.color, target: head.target }
}
