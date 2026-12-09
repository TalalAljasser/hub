import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen } from 'lucide-react'
import { Square } from '../../components/Square'
import { cx } from '../../components/ui'
import { db, getOwn } from '../../db'
import { formatClock, todayKey } from '../../lib/dates'
import { useSetting } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { DEFAULT_PRAYER, countdown, hasLocation, nextPrayer, prayerTimesFor, type PrayerSettings } from '../../lib/prayer'
import type { PrayerMark } from '../../types'
import type { SquareProps } from '../types'
import { isRamadan } from './fasting'
import { useFastingTimes } from './hooks'
import { PRAYERS, prayerLogId } from './prayerLog'
import { DEFAULT_QURAN, type QuranPrefs } from './quran'
import { useQuranLogs } from './store'

/** Faith on the hub: the next prayer with a countdown, then today's Quran (or iftar in Ramadan). */
export function FaithSquare({ go, now, size = 'small' }: SquareProps) {
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const located = hasLocation(prayer)
  const next = located ? nextPrayer(prayer, now) : null
  const ramadan = located && isRamadan(now)

  if (!next) {
    return (
      // Opens Settings at the Location card.
      <Square section="prayer" go={(_, p) => go('settings', p)} params={{ focus: 'location' }} size={size}>
        <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">Set your location to see prayer times, even offline.</p>
        <p className="mt-auto text-sm font-semibold text-violet-600 dark:text-violet-400">Set location</p>
      </Square>
    )
  }
  return (
    <Square section="prayer" go={go} size={size}>
      <p className="text-[22px] leading-tight font-bold md:text-2xl">{next.name}</p>
      <p className="text-sm text-slate-500 tabular-nums dark:text-slate-400">
        {formatClock(next.time)} · <span className="font-semibold text-violet-600 dark:text-violet-400">in {countdown(next.time, now)}</span>
      </p>
      <PrayedDots today={todayKey(now)} />
      {size !== 'small' && (
        <ul className={cx('mt-2 grid gap-1 text-xs tabular-nums', size === 'wide' ? 'grid-cols-5' : 'grid-cols-1')}>
          {(prayerTimesFor(prayer, now) ?? [])
            .filter((p) => p.isPrayer)
            .map((p) => (
              <li
                key={p.key}
                className={cx(
                  'flex justify-between gap-1',
                  size === 'wide' && 'flex-col items-center',
                  p.key === next.key && next.time.getDate() === now.getDate() ? 'font-semibold text-violet-600 dark:text-violet-400' : 'text-slate-500 dark:text-slate-400',
                )}
              >
                <span>{p.name}</span>
                <span>{formatClock(p.time)}</span>
              </li>
            ))}
        </ul>
      )}
      <div className="mt-auto">{ramadan ? <Iftar now={now} /> : <Quran now={now} />}</div>
    </Square>
  )
}

const DOT: Record<PrayerMark, string> = {
  ontime: 'bg-emerald-500',
  late: 'bg-amber-400',
  missed: 'bg-rose-500',
  qada: 'bg-sky-500',
}

/** Today's five prayers as dots, coloured once marked in the prayer log. */
function PrayedDots({ today }: { today: string }) {
  const marks = useLiveQuery(() => getOwn(db.prayerLogs, prayerLogId(today)).then((l) => l?.marks ?? {}), [today])
  if (!marks) return null
  const done = PRAYERS.filter((p) => marks[p]).length
  return (
    <p className="mt-1.5 flex items-center gap-1" aria-label={`${done} of 5 prayers marked today`}>
      {PRAYERS.map((p) => (
        <span key={p} className={cx('h-1.5 w-1.5 rounded-full', marks[p] ? DOT[marks[p]!] : 'bg-slate-200 dark:bg-slate-700')} />
      ))}
    </p>
  )
}

function Quran({ now }: { now: Date }) {
  const today = todayKey(now)
  const logs = useQuranLogs()
  const [prefs] = usePref<QuranPrefs>('quran', DEFAULT_QURAN)
  const pages = logs.find((l) => l.date === today)?.pages ?? 0
  const goal = Math.max(1, prefs.dailyPages)
  const met = pages >= goal
  return (
    <>
      <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <BookOpen size={12} className="shrink-0" /> Quran
        <span className="ml-auto font-semibold text-slate-700 tabular-nums dark:text-slate-200">
          {pages}/{goal}
        </span>
      </p>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className={cx('h-full rounded-full', met ? 'bg-emerald-500' : 'bg-emerald-400 dark:bg-emerald-500/80')} style={{ width: `${Math.min(100, (pages / goal) * 100)}%` }} />
      </div>
    </>
  )
}

function Iftar({ now }: { now: Date }) {
  const times = useFastingTimes(now)
  if (!times) return null
  const fasting = times.phase === 'fasting'
  return (
    <p className="text-xs text-slate-500 dark:text-slate-400">
      {fasting ? 'Iftar' : 'Suhoor ends'}{' '}
      <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-200">
        {formatClock(fasting ? times.maghrib : times.phase === 'evening' ? times.tomorrowFajr : times.fajr)}
      </span>
    </p>
  )
}
