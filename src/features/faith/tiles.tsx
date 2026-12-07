import { BookOpen, Flame, MapPin, Moon } from 'lucide-react'
import { Tile } from '../../components/Tile'
import { Toggle, cx } from '../../components/ui'
import { formatClock, todayKey } from '../../lib/dates'
import { usePref } from '../../lib/prefs'
import { countdown } from '../../lib/prayer'
import type { TileProps } from '../types'
import { hijriDay, isRamadan } from './fasting'
import { useFastingTimes } from './hooks'
import { DEFAULT_QURAN, khatmaPercent, lastKnownPage, quranStreak, type QuranPrefs } from './quran'
import { logQuran, toggleRamadanFast, useFast, useQuranLogs } from './store'

const pctFmt = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 })

/** Today's Quran reading against the daily goal, and khatma progress. 1 column. */
export function QuranTile({ go, now, className }: TileProps) {
  const today = todayKey(now)
  const logs = useQuranLogs()
  const [prefs] = usePref<QuranPrefs>('quran', DEFAULT_QURAN)
  const pages = logs.find((l) => l.date === today)?.pages ?? 0
  const goal = Math.max(1, prefs.dailyPages)
  const page = lastKnownPage(logs)
  const streak = quranStreak(logs, today)
  const met = pages >= goal

  return (
    <Tile
      label="Quran"
      icon={<BookOpen size={14} />}
      tone="bg-emerald-600"
      meta={
        streak > 0 ? (
          <span className="flex items-center gap-0.5" title={`${streak}-day streak`}>
            <Flame size={12} /> {streak}
          </span>
        ) : undefined
      }
      onOpen={() => go('prayer', { tab: 'quran' })}
      className={className}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-2xl leading-tight font-bold tabular-nums">
          {pages}
          <span className="text-base font-semibold text-slate-400 dark:text-slate-500">/{goal}</span>
        </p>
        <button
          type="button"
          aria-label="Log one page read today"
          onClick={(e) => {
            e.stopPropagation()
            void logQuran(today, { add: 1 })
          }}
          className="shrink-0 rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 active:scale-95 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
        >
          +1 page
        </button>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">{met ? 'Goal reached today' : 'pages today'}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={cx('h-full rounded-full', met ? 'bg-emerald-500' : 'bg-emerald-400 dark:bg-emerald-500/80')}
          style={{ width: `${Math.min(100, (pages / goal) * 100)}%` }}
        />
      </div>
      <p className="mt-auto pt-2 text-xs text-slate-500 dark:text-slate-400">
        {page ? (
          <>
            Khatma <span className="font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">{pctFmt.format(khatmaPercent(page) / 100)}</span>
          </>
        ) : (
          'Log a page to track your khatma'
        )}
      </p>
    </Tile>
  )
}

/** Suhoor and iftar countdown with a "fasted today" switch; only shown during Ramadan. 2 columns. */
export function RamadanTile(props: TileProps) {
  return isRamadan(props.now) ? <RamadanTileBody {...props} /> : null
}

function RamadanTileBody({ go, now, className }: TileProps) {
  const today = todayKey(now)
  const times = useFastingTimes(now)
  const fast = useFast(today)
  const fasted = fast?.kind === 'ramadan'
  const day = hijriDay(now)

  return (
    <Tile
      label="Ramadan"
      icon={<Moon size={14} />}
      tone="bg-violet-500"
      meta={day ? `Day ${day}` : undefined}
      onOpen={() => go('prayer', { tab: 'fasting' })}
      className={className}
    >
      {times ? (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {times.label} at {formatClock(times.next)}
            </p>
            <p className="text-2xl leading-tight font-bold tabular-nums">in {countdown(times.next, now)}</p>
          </div>
          <dl className="shrink-0 space-y-0.5 text-right text-xs text-slate-500 dark:text-slate-400">
            <div className="flex justify-end gap-1.5">
              <dt>Suhoor</dt>
              <dd className={cx('font-semibold tabular-nums', times.phase !== 'fasting' && 'text-violet-600 dark:text-violet-400')}>
                {formatClock(times.phase === 'evening' ? times.tomorrowFajr : times.fajr)}
              </dd>
            </div>
            <div className="flex justify-end gap-1.5">
              <dt>Iftar</dt>
              <dd className={cx('font-semibold tabular-nums', times.phase === 'fasting' && 'text-violet-600 dark:text-violet-400')}>
                {formatClock(times.maghrib)}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <p className="flex items-start gap-1.5 text-sm text-slate-500 dark:text-slate-400">
          <MapPin size={14} className="mt-0.5 shrink-0" /> Set your location to see suhoor and iftar times.
        </p>
      )}
      {/* Stop taps on the switch from opening the section. */}
      <div
        className="mt-auto flex items-center justify-between gap-3 pt-3"
        onClick={(e) => e.stopPropagation()}
      >
        <span className={cx('text-sm font-medium', fasted ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300')}>
          {fasted ? 'Fasted today' : 'Fasting today?'}
        </span>
        <Toggle
          checked={fasted}
          disabled={fast === undefined}
          onChange={(v) => void toggleRamadanFast(today, v)}
          label="Fasted today"
        />
      </div>
    </Tile>
  )
}
