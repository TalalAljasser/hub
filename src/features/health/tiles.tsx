import { Activity, Check, Dumbbell, Plus, Repeat2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { Tile } from '../../components/Tile'
import { cx } from '../../components/ui'
import { todayKey } from '../../lib/dates'
import { useWhoop } from '../../lib/whoop'
import type { TileProps } from '../types'
import { useHabitLogsOn, useHabits, useStoredDraft, useTemplates, useWorkouts } from './data'
import { countMap, countsFor, isMet, progress, sortHabits } from './habits'
import { BAND_RING, BAND_TEXT, formatHours, formatStrain, recoveryBand } from './recovery'
import { RING_TEXT } from './colors'
import { Ring } from './Ring'
import { bumpHabit } from './store'
import { daysAgo, draftSets, nextTemplate, sortWorkouts } from './workouts'

/** Today's habits with a ring each; tap a ring to add one. Two columns wide. */
export function HabitsTile({ go, now, className }: TileProps) {
  const today = todayKey(now)
  const habits = sortHabits(useHabits())
  const counts = countMap(useHabitLogsOn(today))
  const countOn = (id: string) => countsFor(counts, id)(today)
  const done = habits.filter((h) => isMet(countOn(h.id), h.target)).length

  return (
    <Tile
      label="Habits"
      icon={<Repeat2 size={14} />}
      tone="bg-teal-500"
      meta={habits.length > 0 ? `${done} of ${habits.length} done` : undefined}
      onOpen={() => go('health', { tab: 'habits' })}
      className={className}
    >
      {habits.length === 0 ? (
        <>
          <p className="text-sm text-slate-500 dark:text-slate-400">Water, reading, a daily walk: tick off the small things.</p>
          <p className="mt-auto pt-2 text-sm font-semibold text-teal-600 dark:text-teal-400">Add a habit</p>
        </>
      ) : (
        <div className="-mx-1 grid flex-1 grid-cols-4 content-center gap-1">
          {habits.slice(0, 4).map((h) => {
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
                aria-label={`Add one to ${h.name} (${count} of ${h.target})`}
                className="flex min-w-0 flex-col items-center gap-1 rounded-xl px-0.5 py-1 transition hover:bg-slate-100 active:scale-95 dark:hover:bg-slate-800"
              >
                <Ring value={progress(count, h.target)} size={44} stroke={4.5} color={RING_TEXT[h.color]}>
                  {met ? (
                    <Check size={18} strokeWidth={3} className={RING_TEXT[h.color]} />
                  ) : h.target > 1 ? (
                    <span className="text-xs font-semibold tabular-nums">{count}</span>
                  ) : (
                    <Plus size={16} className="text-slate-400 dark:text-slate-500" />
                  )}
                </Ring>
                <span className={cx('w-full truncate text-center text-[11px] font-medium', met ? 'text-slate-400 dark:text-slate-500' : 'text-slate-600 dark:text-slate-300')}>
                  {h.name}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </Tile>
  )
}

/** Whoop recovery, sleep and strain. Two columns wide. */
export function RecoveryTile({ go, className }: TileProps) {
  const { data, available } = useWhoop()
  const linked = available && data.configured && data.connected
  const r = data.recovery
  const band = r ? recoveryBand(r.score) : null

  return (
    <Tile label="Recovery" icon={<Activity size={14} />} tone="bg-rose-500" onOpen={() => go('health', { tab: 'whoop' })} className={className}>
      {linked ? (
        <div className="flex flex-1 items-center gap-4">
          <Ring value={r ? r.score / 100 : 0} size={64} stroke={7} color={band ? BAND_RING[band] : ''}>
            <span className={cx('text-lg font-bold tabular-nums', band ? BAND_TEXT[band] : 'text-slate-400')}>
              {r ? `${Math.round(r.score)}%` : '–'}
            </span>
          </Ring>
          <div className="min-w-0 flex-1">
            <dl className="grid grid-cols-2 gap-x-3">
              <div className="min-w-0">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Sleep</dt>
                <dd className="truncate font-semibold tabular-nums">{data.sleep ? formatHours(data.sleep.hours) : '–'}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Strain</dt>
                <dd className="truncate font-semibold tabular-nums">{data.strain ? formatStrain(data.strain.score) : '–'}</dd>
              </div>
            </dl>
            {r && (
              <p className="mt-1 truncate text-xs text-slate-400 tabular-nums dark:text-slate-500">
                HRV {Math.round(r.hrv)} ms · RHR {Math.round(r.rhr)}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 items-center gap-3">
          <Ring value={0} size={44} stroke={5} color="">
            <span className="text-xs font-semibold text-slate-400">–</span>
          </Ring>
          <div className="min-w-0">
            <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">
              {!available
                ? 'Whoop needs the Hub server.'
                : !data.configured
                  ? 'Whoop isn’t set up yet.'
                  : 'See recovery, sleep and strain here.'}
            </p>
            {available && data.configured && <p className="mt-0.5 text-sm font-semibold text-rose-600 dark:text-rose-400">Connect Whoop</p>}
          </div>
        </div>
      )}
    </Tile>
  )
}

/** What to train next and when you last did. One column wide. */
export function WorkoutTile({ go, now, className }: TileProps) {
  const today = todayKey(now)
  const templates = useTemplates()
  const workouts = useWorkouts()
  const draft = useStoredDraft()
  const next = nextTemplate(templates, workouts)
  const last = sortWorkouts(workouts)[0]

  let body: ReactNode
  if (draft) {
    const n = draftSets(draft).length
    body = (
      <>
        <p className="text-xs font-semibold tracking-wide text-rose-600 uppercase dark:text-rose-400">In progress</p>
        <p className="line-clamp-2 text-xl leading-tight font-bold">{draft.name}</p>
        <p className="mt-auto pt-2 text-sm text-slate-500 dark:text-slate-400">
          {n} set{n === 1 ? '' : 's'} · <span className="font-semibold text-rose-600 dark:text-rose-400">Continue</span>
        </p>
      </>
    )
  } else if (next || last) {
    body = (
      <>
        {next && (
          <>
            <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">Next</p>
            <p className="line-clamp-2 text-xl leading-tight font-bold">{dayName(next.name)}</p>
          </>
        )}
        {last && (
          <p className="mt-auto pt-2 text-xs leading-snug text-slate-500 dark:text-slate-400">
            Last: {last.name} · {daysAgo(last.date, today)}
          </p>
        )}
      </>
    )
  } else {
    body = (
      <>
        <p className="text-sm text-slate-500 dark:text-slate-400">Log your sets and see what to train next.</p>
        <p className="mt-auto pt-2 text-sm font-semibold text-rose-600 dark:text-rose-400">Start a workout</p>
      </>
    )
  }

  return (
    <Tile label="Workout" icon={<Dumbbell size={14} />} tone="bg-rose-500" onOpen={() => go('health', { tab: 'workouts' })} className={className}>
      {body}
    </Tile>
  )
}

/** "Pull" -> "Pull day"; longer names ("Upper body", "Leg day") stay as they are. */
function dayName(name: string): string {
  return /\s/.test(name.trim()) || /day$/i.test(name.trim()) ? name : `${name} day`
}
