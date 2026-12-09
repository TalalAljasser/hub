import { format } from 'date-fns'
import { BellOff, Flame, Pause, Play, Square, Trash2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { SwipeRow } from '../../components/SwipeRow'
import { removeWithUndo } from '../../components/Toast'
import { Button, Card, Field, IconButton, Segmented, cx } from '../../components/ui'
import { DOT, asColor } from '../../lib/colors'
import { formatClock, fromKey, relativeDay, toKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useOnline, type Go } from '../../lib/hooks'
import type { Course } from '../../types'
import { useRecentSessions, useStudySessions, useStudyTimer } from './data'
import { STROKE, courseLabel } from './format'
import { ChartLegend, StudyChart } from './StudyChart'
import { finishStudy, pauseStudy, resumeStudy, startStudy } from './store'
import { formatCountdown, formatMinutes, studyStats, studyStreak, weeklyTotals } from './study'

const WEEKS = 8

type Length = '25' | '50' | 'custom'

const R = 54
const CIRCUMFERENCE = 2 * Math.PI * R

export function StudyTab({ courses, go }: { courses: Course[]; go: Go }) {
  const { timer, status, remainingMs, elapsedMs, progress, now } = useStudyTimer()
  const online = useOnline()
  const byId = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses])
  const active = courses.filter((c) => !c.archived)
  const [courseId, setCourseId] = useState('')
  const [length, setLength] = useState<Length>('25')
  const [custom, setCustom] = useState('40')
  const minutes = length === 'custom' ? Number(custom) : Number(length)
  const valid = Number.isFinite(minutes) && minutes >= 1 && minutes <= 600
  const busy = status === 'running' || status === 'paused'

  const sessions = useStudySessions(0)
  const stats = studyStats(sessions, now)
  const streak = studyStreak(sessions, now)
  const weeks = useMemo(() => weeklyTotals(sessions, now, WEEKS), [sessions, now])
  const [picked, setPicked] = useState<number | null>(null)
  const selected = picked ?? weeks.length - 1
  const week = weeks[selected]
  const inChart = [...new Set(weeks.flatMap((w) => w.byCourse.map((b) => b.courseId)))]
  const recent = useRecentSessions(6)
  const maxMinutes = Math.max(1, ...week.byCourse.map((b) => b.minutes))

  const shownCourse = busy ? (timer.courseId ? byId.get(timer.courseId) : undefined) : byId.get(courseId)
  const ring = shownCourse ? STROKE[asColor(shownCourse.color)] : 'text-accent-500'
  const just = !busy && recent[0] && now.getTime() - recent[0].createdAt < 2 * 60_000 ? recent[0] : undefined

  return (
    <div className="grid gap-4 md:grid-cols-2 md:items-start">
      <Card>
        <div className="relative mx-auto aspect-square w-full max-w-56">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
            <circle cx="60" cy="60" r={R} fill="none" strokeWidth="7" className="stroke-slate-100 dark:stroke-slate-800" />
            <circle
              cx="60"
              cy="60"
              r={R}
              fill="none"
              stroke="currentColor"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - (busy ? progress : 0))}
              className={cx(ring, 'transition-[stroke-dashoffset] duration-1000 ease-linear')}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center" role="timer" aria-live="off">
            <span className="text-5xl font-bold tracking-tight tabular-nums">
              {formatCountdown(busy ? remainingMs : valid ? minutes * 60_000 : 0)}
            </span>
            <span className="mt-1 max-w-[70%] truncate text-sm text-slate-500 dark:text-slate-400">
              {status === 'paused' ? 'Paused' : busy ? (shownCourse?.name ?? 'Focus') : 'Ready when you are'}
            </span>
          </div>
        </div>

        {busy ? (
          <>
            <p className="mt-2 text-center text-sm text-slate-500 dark:text-slate-400">
              {shownCourse ? shownCourse.name : 'Focus session'} · {formatMinutes(timer.durationMs / 60_000)}
              {elapsedMs >= 60_000 && ` · ${formatMinutes(Math.floor(elapsedMs / 60_000))} done`}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {status === 'paused' ? (
                <Button variant="primary" onClick={() => void resumeStudy(shownCourse?.name)}>
                  <Play size={16} /> Resume
                </Button>
              ) : (
                <Button variant="primary" onClick={() => void pauseStudy()}>
                  <Pause size={16} /> Pause
                </Button>
              )}
              <Button
                onClick={() => {
                  if (elapsedMs < 60_000 || confirm(`Stop now and save ${formatMinutes(Math.round(elapsedMs / 60_000))} of focus?`)) {
                    void finishStudy(timer.startedAt, true)
                  }
                }}
              >
                <Square size={14} /> Stop
              </Button>
            </div>
            {timer.notify === false && status === 'running' && (
              <p className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
                <BellOff size={14} className="mt-0.5 shrink-0" />
                {online ? (
                  <span>
                    Turn on reminders in{' '}
                    <button type="button" className="font-medium text-accent-600 underline-offset-2 hover:underline dark:text-accent-400" onClick={() => go('settings', { focus: 'reminders' })}>
                      Settings
                    </button>{' '}
                    to get a notification when it ends.
                  </span>
                ) : (
                  <span>You’re offline, so this session won’t send a notification. Keep Hub open to see when it ends.</span>
                )}
              </p>
            )}
          </>
        ) : (
          <div className="mt-4 space-y-3">
            {just && (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-center text-sm font-medium text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
                Nice work! {formatMinutes(just.minutes)} of focus saved.
              </p>
            )}
            <Field label="Course">
              <select className="field" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                <option value="">No course</option>
                {active.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Length</span>
              <div className="flex flex-wrap items-center gap-2">
                <Segmented
                  value={length}
                  onChange={setLength}
                  options={[
                    { value: '25', label: '25 min' },
                    { value: '50', label: '50 min' },
                    { value: 'custom', label: 'Custom' },
                  ]}
                />
                {length === 'custom' && (
                  <label className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
                    <input
                      className="field w-20 py-1"
                      inputMode="numeric"
                      value={custom}
                      onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, ''))}
                      aria-label="Minutes"
                    />
                    min
                  </label>
                )}
              </div>
            </div>
            <Button
              variant="primary"
              className="w-full"
              disabled={!valid}
              onClick={() => {
                haptic()
                void startStudy(minutes, byId.get(courseId))
              }}
            >
              <Play size={16} /> Start
            </Button>
          </div>
        )}
      </Card>

      <div className="space-y-4">
        <Card title="Focus time">
          <div className="grid grid-cols-3 gap-2">
            <Stat label="Today" value={formatMinutes(stats.today)} />
            <Stat label="This week" value={formatMinutes(stats.week)} />
            <Stat
              label="Streak"
              value={
                <span className="flex items-center gap-1">
                  {streak.current}
                  <Flame size={18} className={streak.current ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600'} />
                </span>
              }
            />
          </div>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {streak.current === 0
              ? 'Focus today to start a streak.'
              : streak.studiedToday
                ? `${streak.current} ${streak.current === 1 ? 'day' : 'days'} in a row${streak.best > streak.current ? ` · best ${streak.best}` : ''}.`
                : `${streak.current} ${streak.current === 1 ? 'day' : 'days'} in a row: focus today to keep it going.`}
          </p>

          {weeks.some((w) => w.minutes > 0) ? (
            <>
              <div className="mt-4">
                <StudyChart weeks={weeks} courses={byId} selected={selected} onSelect={setPicked} />
                <ChartLegend ids={inChart} courses={byId} />
              </div>
              <h3 className="mt-4 mb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                {selected === weeks.length - 1 ? 'This week' : `Week of ${format(fromKey(week.start), 'd MMM')}`} · {formatMinutes(week.minutes)}
              </h3>
              {week.byCourse.length > 0 ? (
                <ul className="space-y-2.5">
                  {week.byCourse.map((b) => {
                    const c = b.courseId ? byId.get(b.courseId) : undefined
                    return (
                      <li key={b.courseId ?? 'none'}>
                        <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                          <span className="truncate">{courseLabel(c)}</span>
                          <span className="shrink-0 text-xs text-slate-500 tabular-nums dark:text-slate-400">{formatMinutes(b.minutes)}</span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className={cx('h-full rounded-full', c ? DOT[asColor(c.color)] : 'bg-slate-400')}
                            style={{ width: `${Math.max(3, (b.minutes / maxMinutes) * 100)}%` }}
                          />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">No focus time that week.</p>
              )}
            </>
          ) : (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">No focus sessions yet. Start one to see your time add up, week by week.</p>
          )}
        </Card>

        {recent.length > 0 && (
          <Card title="Recent sessions">
            <ul className="-mx-1 divide-y divide-slate-100 dark:divide-slate-800">
              {recent.map((s) => {
                const c = s.courseId ? byId.get(s.courseId) : undefined
                const d = new Date(s.start)
                const remove = () => void removeWithUndo('studySessions', s.id, `${formatMinutes(s.minutes)} session deleted`)
                return (
                  <li key={s.id}>
                    <SwipeRow left={{ label: 'Delete', icon: <Trash2 size={16} />, tone: 'bg-rose-500', onAction: remove }} className="bg-white dark:bg-slate-900">
                    <div className="flex items-center gap-3 px-1 py-1.5">
                    <span className={cx('h-2 w-2 shrink-0 rounded-full', c ? DOT[asColor(c.color)] : 'bg-slate-300 dark:bg-slate-600')} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{courseLabel(c)}</span>
                      <span className="block text-xs text-slate-400 dark:text-slate-500">
                        {relativeDay(toKey(d), now)} · {formatClock(d)}
                      </span>
                    </span>
                    <span className="text-sm font-medium tabular-nums">{formatMinutes(s.minutes)}</span>
                    <IconButton label="Delete session" className="h-8 w-8" onClick={remove}>
                      <Trash2 size={15} />
                    </IconButton>
                    </div>
                    </SwipeRow>
                  </li>
                )
              })}
            </ul>
          </Card>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/50">
      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
      <p className="text-xl font-bold tracking-tight tabular-nums sm:text-2xl">{value}</p>
    </div>
  )
}
