import { Activity, Check, Dumbbell, Plus } from 'lucide-react'
import { Square } from '../../components/Square'
import { cx } from '../../components/ui'
import { formatNumber, t } from '../../i18n'
import { tx } from '../../i18n/react'
import { todayKey } from '../../lib/dates'
import { useProfile } from '../../lib/profile'
import { useWhoop } from '../../lib/whoop'
import type { SquareProps } from '../types'
import { useHabitLogsOn, useHabits, useStoredDraft, useTemplates, useWorkouts } from './data'
import { countMap, countsFor, isMet, progress, sortHabits } from './habits'
import { BAND_TEXT, formatHours, recoveryBand } from './recovery'
import { RING_TEXT } from './colors'
import { formatPercent } from './format'
import { Ring } from './Ring'
import { bumpHabit } from './store'
import { daysAgo, nextTemplate, sortWorkouts } from './workouts'

/** Health: today's habits as rings (tap one to add), then Whoop recovery or what to train next. */
export function HealthSquare({ go, now, size = 'small' }: SquareProps) {
  const today = todayKey(now)
  const habits = sortHabits(useHabits())
  const counts = countMap(useHabitLogsOn(today))
  const countOn = (id: string) => countsFor(counts, id)(today)
  const done = habits.filter((h) => isMet(countOn(h.id), h.target)).length

  return (
    // Opens Health's Today, or Habits while the tile is asking you to add your first habit.
    <Square section="health" go={go} params={habits.length === 0 ? { tab: 'habits' } : undefined} size={size} meta={habits.length > 0 ? `${formatNumber(done)}/${formatNumber(habits.length)}` : undefined}>
      {habits.length === 0 ? (
        <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">{t('Add a habit to tick off each day.')}</p>
      ) : (
        <div className={cx('-mx-1 grid gap-y-1', size === 'wide' ? 'grid-cols-8' : 'grid-cols-4')}>
          {habits.slice(0, size === 'small' ? 4 : size === 'wide' ? 8 : 12).map((h) => {
            const count = countOn(h.id)
            const met = isMet(count, h.target)
            return (
              <button
                key={h.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  void bumpHabit(h.id, today, 1)
                }}
                aria-label={t('Add one to {name} ({count} of {target})', { name: h.name, count, target: h.target })}
                className="flex min-w-0 flex-col items-center gap-0.5 rounded-lg py-0.5 transition active:scale-90"
              >
                <Ring value={progress(count, h.target)} size={30} stroke={3.5} color={RING_TEXT[h.color]}>
                  {met ? (
                    <Check size={13} strokeWidth={3} className={RING_TEXT[h.color]} />
                  ) : h.target > 1 ? (
                    <span className="text-xs font-semibold tabular-nums">{formatNumber(count)}</span>
                  ) : (
                    <Plus size={12} className="text-slate-400 dark:text-slate-500" />
                  )}
                </Ring>
                <span className="w-full truncate text-center text-xs text-slate-500 dark:text-slate-400">{h.name}</span>
              </button>
            )
          })}
        </div>
      )}
      <div className="mt-auto">
        <HealthLine now={now} />
      </div>
    </Square>
  )
}

/** One line under the habits: a workout in progress, Whoop recovery (when it's on), a nudge to connect, or the next workout. */
function HealthLine({ now }: { now: Date }) {
  const today = todayKey(now)
  const [profile] = useProfile()
  const { data, available } = useWhoop(profile.whoop)
  const templates = useTemplates()
  const workouts = useWorkouts()
  const draft = useStoredDraft()
  const r = data.recovery
  const band = r ? recoveryBand(r.score) : null

  if (draft) {
    return (
      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
        <span className="font-semibold text-rose-600 dark:text-rose-400">{t('Workout on')}</span> · {draft.name}
      </p>
    )
  }
  if (available && data.configured && data.connected) {
    return (
      <p className="flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
        <Activity size={12} className="shrink-0" /> {t('Recovery')}
        <span className={cx('font-bold tabular-nums', band ? BAND_TEXT[band] : '')}>{r ? formatPercent(Math.round(r.score) / 100) : '–'}</span>
        {data.sleep && <span className="truncate">· {t('{time} sleep', { time: formatHours(data.sleep.hours) })}</span>}
      </p>
    )
  }
  if (available && data.configured) return <p className="truncate text-xs font-semibold text-rose-600 dark:text-rose-400">{t('Connect Whoop')}</p>
  const next = nextTemplate(templates, workouts)
  const last = sortWorkouts(workouts)[0]
  if (!next && !last) return null
  return (
    <p className="flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
      <Dumbbell size={12} className="shrink-0" />
      {next ? (
        tx('Next {name}', { name: <span className="font-semibold text-slate-700 dark:text-slate-200">{next.name}</span> })
      ) : (
        t('Last {when}', { when: daysAgo(last!.date, today) })
      )}
    </p>
  )
}
