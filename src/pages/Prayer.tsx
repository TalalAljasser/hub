import { addDays } from 'date-fns'
import { MapPin, Moon, Settings2 } from 'lucide-react'
import { Button, Card, cx } from '../components/ui'
import { inCountdown, methodName, prayerName } from '../features/faith/labels'
import { QadaCard, TodayPrayers, WeekCard } from '../features/faith/PrayerLogCards'
import { usePrayerLogs } from '../features/faith/prayerStore'
import { useLocation } from '../features/profile/useLocation'
import { t } from '../i18n'
import { formatClock, hijriDate, todayKey } from '../lib/dates'
import { useNow, type Go } from '../lib/hooks'
import { nextPrayer, prayerTimesFor, type PrayerTime } from '../lib/prayer'

/** The Prayer tab of Faith: today's times with the prayer log, tomorrow's times, the week and qada. */
export function PrayerPage({ go }: { go: Go }) {
  const now = useNow(15_000)
  const today = todayKey(now)
  const { settings: prayer, located } = useLocation()
  const logs = usePrayerLogs()
  const times = located ? prayerTimesFor(prayer, now) : null
  const tomorrow = located ? prayerTimesFor(prayer, addDays(now, 1)) : null
  const next = located ? nextPrayer(prayer, now) : null
  const method = methodName(prayer.method)

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {located ? (
        <section className="card overflow-hidden md:col-span-2">
          <div className="bg-gradient-to-br from-accent-500 to-accent-700 px-5 py-5 text-white">
            <p className="text-xs font-semibold tracking-wide text-white/75 uppercase">{t('Next prayer')}</p>
            <div className="mt-1 flex items-end justify-between gap-4">
              <p className="text-3xl font-bold">
                {next && prayerName(next.key)} <span className="font-semibold text-white/80">{next && formatClock(next.time)}</span>
              </p>
              <p className="text-2xl font-semibold tabular-nums">{next && inCountdown(next.time, now)}</p>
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
      ) : (
        <section className="card flex flex-col items-start gap-3 p-4 sm:flex-row sm:items-center md:col-span-2">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300">
            <Moon size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-medium">{t('Set your location for prayer times')}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('They’re worked out on this device, so they work offline. You can log your prayers either way.')}</p>
          </div>
          <Button variant="primary" onClick={() => go('settings', { focus: 'location' })}>
            <MapPin size={15} /> {t('Set location')}
          </Button>
        </section>
      )}

      <TodayPrayers times={times} logs={logs} today={today} now={now} next={next} />
      {tomorrow ? (
        <Card title={t('Tomorrow')}>
          <TimeList times={tomorrow} next={next} />
        </Card>
      ) : (
        <QadaCard logs={logs} />
      )}

      <WeekCard logs={logs} today={today} />
      {tomorrow && <QadaCard logs={logs} />}

      {located && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-slate-500 md:col-span-2 dark:text-slate-400">
          <span>{prayer.madhab === 'hanafi' ? t('{method} · Hanafi Asr', { method }) : t('{method} · Standard Asr', { method })}</span>
          <Button size="sm" variant="ghost" onClick={() => go('settings', { focus: 'location' })}>
            <Settings2 size={14} /> {t('Change location or method')}
          </Button>
        </div>
      )}
    </div>
  )
}

function TimeList({ times, next }: { times: PrayerTime[]; next: PrayerTime | null }) {
  return (
    <ul className="-mx-1">
      {times.map((p) => {
        const isNext = !!next && p.key === next.key && p.time.getTime() === next.time.getTime()
        return (
          <li
            key={p.key}
            className={cx(
              'flex items-center justify-between rounded-lg px-3 py-2',
              isNext && 'bg-accent-50 font-semibold text-accent-700 dark:bg-accent-500/15 dark:text-accent-300',
              !p.isPrayer && !isNext && 'text-slate-500 dark:text-slate-400',
            )}
          >
            <span>{prayerName(p.key)}</span>
            <span className="tabular-nums">{formatClock(p.time)}</span>
          </li>
        )
      })}
    </ul>
  )
}
