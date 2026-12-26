import { Activity, Flame, HeartPulse, Link2, Moon, RefreshCw, ServerOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, Card, IconButton, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { formatNumber, t, tn } from '../../i18n'
import { dayKeyOf, formatClock, midSentence, relativeDay, todayKey } from '../../lib/dates'
import { useNow, useOnline } from '../../lib/hooks'
import { connectWhoop, disconnectWhoop, useWhoop, type WhoopSummary } from '../../lib/whoop'
import { useProviderAvailable } from '../profile/providers'
import { serverErrorMessage } from '../profile/serverAccess'
import { formatKcal, formatPercent } from './format'
import { BAND_RING, BAND_TEXT, durationMinutes, formatHours, formatMinutes, formatStrain, recoveryBand } from './recovery'
import { Ring } from './Ring'

/** 87 -> "87%" (Whoop gives percentages as 0–100) */
const pct = (n: number) => formatPercent(n / 100)
const app = { app: APP_NAME }

/** Whoop's recovery, sleep, strain and workouts. (Bedtime and the coach are on the Today tab.) */
export function WhoopView() {
  return (
    <div className="space-y-4">
      <WhoopData />
    </div>
  )
}

function WhoopData() {
  const { data, loading, error, available, refresh } = useWhoop()
  const open = useProviderAvailable('whoop')
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  async function connect() {
    setBusy(true)
    setActionError('')
    try {
      await connectWhoop() // leaves for Whoop's sign-in page
    } catch (e) {
      setActionError(serverErrorMessage(e, t('Couldn’t start connecting to Whoop.')))
      setBusy(false)
    }
  }

  async function disconnect() {
    if (!confirm(t('Disconnect Whoop? {app} stops showing your recovery, sleep and strain. You can connect again any time.', app))) return
    setBusy(true)
    setActionError('')
    try {
      await disconnectWhoop()
    } catch (e) {
      setActionError(serverErrorMessage(e, t('Couldn’t disconnect Whoop.')))
    } finally {
      setBusy(false)
    }
  }

  if (!available) {
    return (
      <Notice icon={<ServerOff size={20} />} title={t('Needs the {app} server', app)}>
        {t('Whoop links up through the {app} server (it keeps the Whoop sign-in safe), and this copy of {app} isn’t connected to one.', app)}
      </Notice>
    )
  }

  // First load: nothing cached yet.
  if (data.updatedAt === 0 && loading) {
    return (
      <Notice icon={<RefreshCw size={20} className="animate-spin" />} title={t('Checking Whoop…')}>
        {t('One moment.')}
      </Notice>
    )
  }

  const err = actionError || error

  if (!open && !data.connected) {
    return (
      <Notice icon={<HeartPulse size={20} />} title={t('Whoop is coming soon')}>
        {t('Connecting Whoop isn’t open to everyone yet. Everything else in Health works as normal.')}
      </Notice>
    )
  }

  if (!data.configured) {
    return (
      <Notice icon={<HeartPulse size={20} />} title={t('Whoop isn’t set up yet')}>
        {t('It needs a Whoop developer app — {app} will walk you through it.', app)}
      </Notice>
    )
  }

  if (!data.connected) {
    return (
      <Notice icon={<HeartPulse size={20} />} title={t('Connect Whoop')}>
        <p>{t('See your recovery, sleep and strain here and on the hub, and your Whoop workouts next to the ones you log.')}</p>
        <p className="mt-1">{t('You’ll sign in on Whoop’s site and come straight back. {app} can only read your data.', app)}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={() => void connect()} disabled={busy || !online}>
            <Link2 size={15} /> {busy ? t('Opening Whoop…') : t('Connect Whoop')}
          </Button>
          {!online && <span className="text-xs text-slate-400 dark:text-slate-500">{t('You’re offline.')}</span>}
        </div>
        {err && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{err}</p>}
      </Notice>
    )
  }

  return (
    <>
      <div className="grid gap-4 md:grid-cols-3">
        <RecoveryCard data={data} />
        <SleepCard data={data} />
        <StrainCard data={data} />
      </div>
      <WorkoutsCard data={data} />
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
          <span>{updatedLabel(data.updatedAt)}</span>
          <IconButton label={t('Refresh Whoop')} className="h-8 w-8" onClick={() => void refresh()} disabled={loading || !online}>
            <RefreshCw size={14} className={cx(loading && 'animate-spin')} />
          </IconButton>
          {!online && <span>{t('Offline')}</span>}
        </span>
        <button
          type="button"
          onClick={() => void disconnect()}
          disabled={busy}
          className="text-xs text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline disabled:opacity-50 dark:text-slate-500 dark:hover:text-slate-300"
        >
          {t('Disconnect Whoop')}
        </button>
      </div>
      {err && <p className="px-1 text-sm text-rose-600 dark:text-rose-400">{err}</p>}
    </>
  )
}

function updatedLabel(ms: number): string {
  if (!ms) return t('Not updated yet')
  const d = new Date(ms)
  if (todayKey(d) === todayKey()) return t('Updated {time}', { time: formatClock(d) })
  return t('Updated {day} {time}', { day: relativeDay(todayKey(d)), time: formatClock(d) })
}

/** A day label for Whoop's dates (full times from the server) when they aren't today. */
function fromDay(date: string | undefined): string | null {
  const day = dayKeyOf(date)
  if (!day || day === todayKey()) return null
  return t('From {day}', { day: midSentence(relativeDay(day)) })
}

function Notice({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="card flex gap-3 p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">{icon}</span>
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold">{title}</h2>
        <div className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{children}</div>
      </div>
    </section>
  )
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

function RecoveryCard({ data }: { data: WhoopSummary }) {
  const r = data.recovery
  const band = r ? recoveryBand(r.score) : null
  const from = fromDay(r?.date)
  return (
    <Card title={t('Recovery')} icon={<HeartPulse size={16} className="text-rose-500" />} action={from && <span className="text-xs text-slate-400">{from}</span>}>
      {r && band ? (
        <div className="flex items-center gap-4">
          <Ring value={r.score / 100} size={92} stroke={9} color={BAND_RING[band]}>
            <span className={cx('text-2xl font-bold tabular-nums', BAND_TEXT[band])}>
              {formatNumber(Math.round(r.score))}
              <span className="text-sm font-semibold">%</span>
            </span>
          </Ring>
          <dl className="min-w-0 flex-1 space-y-1 text-sm">
            <Stat label={t('HRV')} value={t('{n} ms', { n: Math.round(r.hrv) })} />
            <Stat label={t('Resting HR')} value={tn(Math.round(r.rhr), '{n} bpm', '{n} bpm')} />
            {r.spo2 != null && <Stat label="SpO₂" value={pct(r.spo2)} />}
            {r.skinTemp != null && <Stat label={t('Skin temp')} value={`${formatNumber(r.skinTemp, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} °C`} />}
          </dl>
        </div>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('No recovery yet. It shows once Whoop has scored your sleep.')}</p>
      )}
    </Card>
  )
}

function SleepCard({ data }: { data: WhoopSummary }) {
  const s = data.sleep
  const from = fromDay(s?.date)
  return (
    <Card title={t('Sleep')} icon={<Moon size={16} className="text-violet-500" />} action={from && <span className="text-xs text-slate-400">{from}</span>}>
      {s ? (
        <>
          <p className="text-3xl leading-tight font-bold tabular-nums">{formatHours(s.hours)}</p>
          {s.performance != null && (
            <div className="mt-2">
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{t('Performance')}</span>
                <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-200">{pct(s.performance)}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.min(100, Math.max(0, s.performance))}%` }} />
              </div>
            </div>
          )}
          <dl className="mt-2 space-y-1 text-sm">
            {s.needHours != null && <Stat label={t('Needed')} value={formatHours(s.needHours)} />}
            {s.efficiency != null && <Stat label={t('Efficiency')} value={pct(s.efficiency)} />}
          </dl>
        </>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('No sleep recorded yet.')}</p>
      )}
    </Card>
  )
}

function StrainCard({ data }: { data: WhoopSummary }) {
  const s = data.strain
  return (
    <Card title={t('Strain today')} icon={<Flame size={16} className="text-sky-500" />}>
      {s ? (
        <div className="flex items-center gap-4">
          <Ring value={s.score / 21} size={92} stroke={9} color="text-sky-500">
            <span className="text-2xl font-bold tabular-nums">{formatStrain(s.score)}</span>
          </Ring>
          <dl className="min-w-0 flex-1 space-y-1 text-sm">
            <Stat label={t('Out of')} value={formatNumber(21)} />
            {s.kcal != null && <Stat label={t('Calories')} value={formatKcal(s.kcal)} />}
            {s.avgHr != null && <Stat label={t('Avg HR')} value={tn(Math.round(s.avgHr), '{n} bpm', '{n} bpm')} />}
          </dl>
        </div>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('No strain yet today.')}</p>
      )}
    </Card>
  )
}

function WorkoutsCard({ data }: { data: WhoopSummary }) {
  const now = useNow(60_000)
  return (
    <Card title={t('Recent Whoop workouts')} icon={<Activity size={16} className="text-rose-500" />}>
      {data.workouts.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('No workouts recorded lately.')}</p>
      ) : (
        <ul className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
          {data.workouts.slice(0, 10).map((w) => {
            const start = new Date(w.start)
            const mins = durationMinutes(w.start, w.end)
            const valid = !Number.isNaN(start.getTime())
            return (
              <li key={w.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{w.sport}</p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {valid ? `${relativeDay(todayKey(start), now)} · ${formatClock(start)}` : ''}
                    {mins > 0 && ` · ${formatMinutes(mins)}`}
                    {w.avgHr ? ` · ${tn(Math.round(w.avgHr), 'avg {n} bpm', 'avg {n} bpm')}` : ''}
                    {w.kcal ? ` · ${formatKcal(w.kcal)}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-end">
                  <span className="block text-lg leading-tight font-bold text-sky-600 tabular-nums dark:text-sky-400">{formatStrain(w.strain)}</span>
                  <span className="block text-xs text-slate-400 dark:text-slate-500">{t('strain')}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
