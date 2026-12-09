import { startOfDay } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Play, Timer } from 'lucide-react'
import { db } from '../../db'
import { Square } from '../../components/Square'
import { cx } from '../../components/ui'
import { formatDateFns, t } from '../../i18n'
import { DOT, asColor } from '../../lib/colors'
import { eventsOn, formatTime, fromKey, toKey } from '../../lib/dates'
import type { Exam } from '../../types'
import type { SquareProps } from '../types'
import { useClassEvents, useStudySessions, useStudyTimer } from './data'
import { URGENCY_TEXT, cap } from './format'
import { examCountdown, splitExams, type Urgency } from './schedule'
import { startStudy } from './store'
import { formatCountdown, formatMinutes } from './study'

const NO_EXAMS: Exam[] = []

/** Exams this close (today, tomorrow, or within the week) are what the tile opens to. */
const EXAM_SOON: Urgency[] = ['now', 'soon', 'week']

/** School: a running study timer, else the next exam, else today's focus time. */
export function SchoolSquare({ go, now, size = 'small' }: SquareProps) {
  const today = toKey(now)
  const { timer, status, remainingMs, progress } = useStudyTimer()
  const sessions = useStudySessions(startOfDay(now).getTime())
  const studied = sessions.reduce((n, s) => n + s.minutes, 0)
  const exams = useLiveQuery(() => db.exams.where('date').aboveOrEqual(today).toArray(), [today]) ?? NO_EXAMS
  const next = splitExams(exams, today).upcoming[0]
  const courseId = status === 'running' || status === 'paused' ? timer.courseId : next?.courseId
  const course = useLiveQuery(() => (courseId ? db.courses.get(courseId) : undefined), [courseId])
  const busy = status === 'running' || status === 'paused'
  const classEvents = useClassEvents()
  const classesToday = eventsOn(classEvents, today).length > 0
  // Tapping the tile opens the study timer while it runs, Exams when an exam is within a
  // week, and otherwise the timetable (School's own page for the day).
  const examSoon = !!next && EXAM_SOON.includes(examCountdown(next, now).urgency)
  const meta =
    studied > 0 && !busy ? (
      <span title={t('{time} studied today', { time: formatMinutes(studied) })} className="flex items-center gap-0.5">
        <Timer size={12} /> {formatMinutes(studied)}
      </span>
    ) : undefined

  if (busy) {
    return (
      <Square section="school" go={go} params={{ tab: 'study' }} size={size} meta={meta}>
        <p className="text-[22px] leading-tight font-bold tabular-nums md:text-2xl">{formatCountdown(remainingMs)}</p>
        <p className="truncate text-sm text-slate-500 dark:text-slate-400">
          {status === 'paused' ? t('Paused') : t('left')}
          {course ? ` · ${course.name}` : ''}
        </p>
        <div className="mt-auto h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className={cx('h-full rounded-full', course ? DOT[asColor(course.color)] : 'bg-indigo-500', status === 'paused' && 'opacity-50')}
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>
      </Square>
    )
  }

  if (next) {
    const when = examCountdown(next, now)
    return (
      <Square section="school" go={go} params={{ tab: examSoon ? 'exams' : 'timetable' }} size={size} meta={meta}>
        <p className="line-clamp-2 text-[15px] leading-snug font-semibold">{next.title}</p>
        {course && (
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', DOT[asColor(course.color)])} />
            <span className="truncate">{course.name}</span>
          </p>
        )}
        {size === 'large' && (
          <ul className="mt-3 space-y-1 text-xs">
            {splitExams(exams, today)
              .upcoming.slice(1, 5)
              .map((x) => (
                <li key={x.id} className="flex justify-between gap-2 text-slate-500 dark:text-slate-400">
                  <span className="truncate">{x.title}</span>
                  <span className="shrink-0 tabular-nums">{formatDateFns(fromKey(x.date), 'd MMM')}</span>
                </li>
              ))}
          </ul>
        )}
        <p className={cx('mt-auto text-sm font-semibold', URGENCY_TEXT[when.urgency])}>{cap(when.label)}</p>
        <p className="truncate text-xs text-slate-400 dark:text-slate-500">
          {formatDateFns(fromKey(next.date), 'EEE d MMM')}
          {next.time && when.urgency !== 'now' ? ` · ${formatTime(next.time)}` : ''}
        </p>
      </Square>
    )
  }

  // No exams ahead: the timetable on a day with classes, otherwise the study timer this tile shows.
  return (
    <Square section="school" go={go} params={{ tab: classesToday ? 'timetable' : 'study' }} size={size}>
      <p className="text-[22px] leading-tight font-bold tabular-nums md:text-2xl">{formatMinutes(studied)}</p>
      <p className="text-sm text-slate-500 dark:text-slate-400">{t('focused today')}</p>
      <div className="mt-auto">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            void startStudy(25)
          }}
          className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
        >
          <Play size={12} fill="currentColor" /> {t('Start {m} min', { m: 25 })}
        </button>
      </div>
    </Square>
  )
}
