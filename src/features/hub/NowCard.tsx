import { CalendarClock, ChevronRight, Clock, Coffee, GraduationCap, ListChecks, ListTodo, Moon, MoonStar, Sun, type LucideIcon } from 'lucide-react'
import { useMemo } from 'react'
import { Skeleton, cx } from '../../components/ui'
import { t } from '../../i18n'
import { DOT } from '../../lib/colors'
import { formatClock, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { Go } from '../../lib/hooks'
import { useDayData, useNextPrayer } from './dayData'
import { buildNow, type NowKind } from './now'
import { dueRoutine, progressOf } from './routines'
import { openSheet } from './sheetStore'
import { useRoutineLogsOn, useRoutinesOrEmpty } from './store'

const ICONS: Record<NowKind, LucideIcon> = {
  live: CalendarClock,
  soon: Clock,
  prayer: Moon,
  exam: GraduationCap,
  routine: ListTodo,
  task: ListChecks,
  free: Coffee,
  clear: Sun,
}

/** What matters this minute, at the top of the hub. Tap it to go there. */
export function NowCard({ go, now, className }: { go: Go; now: Date; className?: string }) {
  const today = todayKey(now)
  const day = useDayData(today)
  const prayer = useNextPrayer(now)
  const routines = useRoutinesOrEmpty()
  const logs = useRoutineLogsOn(today)
  const minute = Math.floor(now.getTime() / 60_000)
  // The prayer object is new each render; its name and time are what matter.
  const prayerName = prayer?.name
  const prayerAt = prayer?.time.getTime()

  const view = useMemo(() => {
    if (!day) return null
    const at = new Date(minute * 60_000)
    const r = dueRoutine(routines, logs, at)
    const p = r ? progressOf(r, logs.find((l) => l.routineId === r.id)) : null
    return buildNow({
      now: at,
      today: day.events,
      tomorrow: day.nextDayEvents,
      tasks: day.open,
      exams: day.exams,
      nextPrayer: prayerName && prayerAt !== undefined ? { name: prayerName, time: new Date(prayerAt) } : null,
      routine: r && p ? { id: r.id, name: r.name, done: p.done, total: p.total, color: r.color } : null,
      rooms: day.rooms,
    })
  }, [day, routines, logs, minute, prayerName, prayerAt])

  if (!view) {
    return (
      <div className={cx('card flex items-center gap-3 p-3.5 md:p-4', className)} aria-busy="true">
        <span className="skeleton h-10 w-10 shrink-0 rounded-xl" />
        <span className="flex-1 space-y-2">
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </span>
      </div>
    )
  }

  const open = () => {
    haptic()
    const target = view.target
    if ('sheet' in target) openSheet({ kind: 'routines', runId: target.id })
    else go(target.route, target.params)
  }
  const late = now.getHours() >= 20 || now.getHours() < 5
  const Icon = view.kind === 'clear' && late ? MoonStar : ICONS[view.kind]
  return (
    <button
      type="button"
      onClick={open}
      className={cx(
        'card group relative flex w-full items-center gap-3 overflow-hidden p-3.5 text-start transition duration-150 outline-none select-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-accent-500 active:scale-[0.99] md:p-4 dark:hover:border-slate-700',
        className,
      )}
      aria-label={[view.headline, view.line1, view.line2].filter(Boolean).join('. ')}
    >
      <span
        className={cx(
          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white',
          view.color ? DOT[view.color] : view.kind === 'free' ? 'bg-emerald-500' : view.kind === 'clear' ? 'bg-slate-400 dark:bg-slate-600' : 'bg-accent-500',
        )}
      >
        <Icon size={20} strokeWidth={2.25} />
      </span>
      <span key={view.headline} className="animate-enter min-w-0 flex-1">
        <span className="block text-xs font-semibold tracking-wide text-accent-600 uppercase tabular-nums dark:text-accent-400">{t('Now · {time}', { time: formatClock(now) })}</span>
        <span className="block truncate text-[17px] leading-snug font-semibold">{view.headline}</span>
        {view.line1 && <span className="block truncate text-sm text-slate-500 dark:text-slate-400">{view.line1}</span>}
        {view.line2 && <span className="mt-0.5 block truncate text-xs text-slate-400 dark:text-slate-500">{view.line2}</span>}
      </span>
      <ChevronRight size={18} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5 dark:text-slate-600" />
    </button>
  )
}
