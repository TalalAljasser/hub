import { format, startOfDay } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { ClipboardList, Play, Timer } from 'lucide-react'
import { db } from '../../db'
import { Tile } from '../../components/Tile'
import { cx } from '../../components/ui'
import { DOT, asColor } from '../../lib/colors'
import { formatTime, fromKey, toKey } from '../../lib/dates'
import type { Exam } from '../../types'
import type { TileProps } from '../types'
import { useStudySessions, useStudyTimer } from './data'
import { URGENCY_TEXT, cap } from './format'
import { examCountdown, splitExams } from './schedule'
import { startStudy } from './store'
import { formatCountdown, formatMinutes } from './study'

const NO_EXAMS: Exam[] = []
const TONE = 'bg-indigo-500'

/** The next exam with a countdown. One column. */
export function ExamsTile({ go, now, className }: TileProps) {
  const today = toKey(now)
  const exams = useLiveQuery(() => db.exams.where('date').aboveOrEqual(today).toArray(), [today]) ?? NO_EXAMS
  const { upcoming } = splitExams(exams, today)
  const next = upcoming[0]
  const course = useLiveQuery(() => (next?.courseId ? db.courses.get(next.courseId) : undefined), [next?.courseId])
  const when = next ? examCountdown(next, now) : null

  return (
    <Tile
      label="Exams"
      icon={<ClipboardList size={14} />}
      tone={TONE}
      meta={upcoming.length > 1 ? upcoming.length : undefined}
      onOpen={() => go('school', { tab: 'exams' })}
      className={className}
    >
      {next && when ? (
        <>
          <p className="line-clamp-2 leading-snug font-semibold">{next.title}</p>
          {course && (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', DOT[asColor(course.color)])} />
              <span className="truncate">{course.name}</span>
            </p>
          )}
          <p className={cx('mt-auto pt-2 text-sm font-semibold', URGENCY_TEXT[when.urgency])}>{cap(when.label)}</p>
          <p className="truncate text-xs text-slate-400 dark:text-slate-500">
            {format(fromKey(next.date), 'EEE, MMM d')}
            {next.time && when.urgency !== 'now' ? ` · ${formatTime(next.time)}` : ''}
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">No exams coming up.</p>
          <p className="mt-auto pt-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400">Add an exam</p>
        </>
      )}
    </Tile>
  )
}

/** Today's focus time, the running timer, and a quick 25-minute start. One column. */
export function StudyTile({ go, now, className }: TileProps) {
  const { timer, status, remainingMs, progress } = useStudyTimer()
  const sessions = useStudySessions(startOfDay(now).getTime())
  const today = sessions.reduce((n, s) => n + s.minutes, 0)
  const course = useLiveQuery(() => (timer.courseId ? db.courses.get(timer.courseId) : undefined), [timer.courseId])
  const busy = status === 'running' || status === 'paused'

  return (
    <Tile
      label="Study"
      icon={<Timer size={14} />}
      tone={TONE}
      meta={busy && today > 0 ? `${formatMinutes(today)} today` : undefined}
      onOpen={() => go('school', { tab: 'study' })}
      className={className}
    >
      {busy ? (
        <>
          <p className="text-2xl leading-tight font-bold tabular-nums">{formatCountdown(remainingMs)}</p>
          <p className="truncate text-sm text-slate-500 dark:text-slate-400">
            {status === 'paused' ? 'Paused' : 'left'}
            {course ? ` · ${course.name}` : ''}
          </p>
          <div className="mt-auto pt-3">
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={cx('h-full rounded-full', course ? DOT[asColor(course.color)] : 'bg-indigo-500', status === 'paused' && 'opacity-50')}
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          </div>
        </>
      ) : (
        <>
          <p className="text-2xl leading-tight font-bold tabular-nums">{formatMinutes(today)}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">focused today</p>
          <div className="mt-auto pt-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                void startStudy(25)
              }}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
            >
              <Play size={12} fill="currentColor" /> Start 25 min
            </button>
          </div>
        </>
      )}
    </Tile>
  )
}
