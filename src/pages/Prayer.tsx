import { addDays } from 'date-fns'
import { MapPin, Moon, Settings2 } from 'lucide-react'
import { Button, Card, Empty, cx } from '../components/ui'
import { formatClock, hijriDate } from '../lib/dates'
import { useNow, useSetting, type Go } from '../lib/hooks'
import {
  DEFAULT_PRAYER,
  METHODS,
  countdown,
  hasLocation,
  nextPrayer,
  prayerTimesFor,
  type PrayerSettings,
  type PrayerTime,
} from '../lib/prayer'

/** The Prayer tab of Faith: today's and tomorrow's times, with a countdown to the next prayer. */
export function PrayerPage({ go }: { go: Go }) {
  const now = useNow(15_000)
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)

  if (!hasLocation(prayer)) {
    return (
      <Empty icon={<Moon size={36} />} title="Set your location first">
        Prayer times are worked out on this device from your location, so they work offline.
        <div className="mt-4">
          <Button variant="primary" onClick={() => go('settings')}>
            <MapPin size={15} /> Set location
          </Button>
        </div>
      </Empty>
    )
  }

  const today = prayerTimesFor(prayer, now)!
  const tomorrow = prayerTimesFor(prayer, addDays(now, 1))!
  const next = nextPrayer(prayer, now)
  const method = METHODS.find((m) => m.key === prayer.method)?.label ?? prayer.method

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card overflow-hidden md:col-span-2">
        <div className="bg-gradient-to-br from-accent-500 to-accent-700 px-5 py-5 text-white">
          <p className="text-xs font-semibold tracking-wide text-white/75 uppercase">Next prayer</p>
          <div className="mt-1 flex items-end justify-between gap-4">
            <p className="text-3xl font-bold">
              {next?.name} <span className="font-semibold text-white/80">{next && formatClock(next.time)}</span>
            </p>
            <p className="text-2xl font-semibold tabular-nums">{next && `in ${countdown(next.time, now)}`}</p>
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/75">
            <span>{hijriDate(now)}</span>
            {prayer.place && (
              <span className="flex items-center gap-1">
                <MapPin size={11} /> {prayer.place}
              </span>
            )}
          </p>
        </div>
      </section>

      <Card title="Today">
        <TimeList times={today} now={now} next={next} />
      </Card>
      <Card title="Tomorrow">
        <TimeList times={tomorrow} now={now} next={next} />
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-slate-500 md:col-span-2 dark:text-slate-400">
        <span>
          {method} · {prayer.madhab === 'hanafi' ? 'Hanafi' : 'Standard'} Asr
        </span>
        <Button size="sm" variant="ghost" onClick={() => go('settings')}>
          <Settings2 size={14} /> Change location or method
        </Button>
      </div>
    </div>
  )
}

function TimeList({ times, now, next }: { times: PrayerTime[]; now: Date; next: PrayerTime | null }) {
  return (
    <ul className="-mx-1">
      {times.map((p) => {
        const isNext = !!next && p.key === next.key && p.time.getTime() === next.time.getTime()
        const past = p.time < now
        return (
          <li
            key={p.key}
            className={cx(
              'flex items-center justify-between rounded-lg px-3 py-2',
              isNext && 'bg-accent-50 font-semibold text-accent-700 dark:bg-accent-500/15 dark:text-accent-300',
              past && 'text-slate-400 dark:text-slate-500',
              !p.isPrayer && !isNext && 'text-slate-500 dark:text-slate-400',
            )}
          >
            <span>{p.name}</span>
            <span className="tabular-nums">{formatClock(p.time)}</span>
          </li>
        )
      })}
    </ul>
  )
}
