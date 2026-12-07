import { Activity, BedDouble, Flame, HeartPulse, Link2, Moon, RefreshCw, ServerOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, Card, Field, IconButton, Segmented, Toggle, cx } from '../../components/ui'
import { dayKeyOf, formatClock, formatTime, relativeDay, todayKey } from '../../lib/dates'
import { useNow, useOnline, type Go } from '../../lib/hooks'
import { DEFAULT_REMINDER_PREFS, usePref, type ReminderPrefs } from '../../lib/prefs'
import { connectWhoop, disconnectWhoop, useWhoop, type WhoopSummary } from '../../lib/whoop'
import { BAND_RING, BAND_TEXT, durationMinutes, formatHours, formatMinutes, formatStrain, recoveryBand, windDownTime } from './recovery'
import { Ring } from './Ring'

const intFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const pctFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })

export function WhoopView({ go }: { go: Go }) {
  return (
    <div className="space-y-4">
      <WhoopData />
      <BedtimeCard go={go} />
    </div>
  )
}

function WhoopData() {
  const { data, loading, error, available, refresh } = useWhoop()
  const online = useOnline()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState('')

  async function connect() {
    setBusy(true)
    setActionError('')
    try {
      await connectWhoop() // leaves for Whoop's sign-in page
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Couldn’t start connecting to Whoop.')
      setBusy(false)
    }
  }

  async function disconnect() {
    if (!confirm('Disconnect Whoop? Hub stops showing your recovery, sleep and strain. You can connect again any time.')) return
    setBusy(true)
    setActionError('')
    try {
      await disconnectWhoop()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Couldn’t disconnect Whoop.')
    } finally {
      setBusy(false)
    }
  }

  if (!available) {
    return (
      <Notice icon={<ServerOff size={20} />} title="Needs the Hub server">
        Whoop links up through the Hub server (it keeps the Whoop sign-in safe), and this copy of Hub isn’t connected to one.
      </Notice>
    )
  }

  // First load: nothing cached yet.
  if (data.updatedAt === 0 && loading) {
    return (
      <Notice icon={<RefreshCw size={20} className="animate-spin" />} title="Checking Whoop…">
        One moment.
      </Notice>
    )
  }

  const err = actionError || error

  if (!data.configured) {
    return (
      <Notice icon={<HeartPulse size={20} />} title="Whoop isn’t set up yet">
        It needs a Whoop developer app — Hub will walk you through it.
      </Notice>
    )
  }

  if (!data.connected) {
    return (
      <Notice icon={<HeartPulse size={20} />} title="Connect Whoop">
        <p>See your recovery, sleep and strain here and on the hub, and your Whoop workouts next to the ones you log.</p>
        <p className="mt-1">You’ll sign in on Whoop’s site and come straight back. Hub can only read your data.</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={() => void connect()} disabled={busy || !online}>
            <Link2 size={15} /> {busy ? 'Opening Whoop…' : 'Connect Whoop'}
          </Button>
          {!online && <span className="text-xs text-slate-400 dark:text-slate-500">You’re offline.</span>}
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
          <IconButton label="Refresh Whoop" className="h-8 w-8" onClick={() => void refresh()} disabled={loading || !online}>
            <RefreshCw size={14} className={cx(loading && 'animate-spin')} />
          </IconButton>
          {!online && <span>Offline</span>}
        </span>
        <button
          type="button"
          onClick={() => void disconnect()}
          disabled={busy}
          className="text-xs text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline disabled:opacity-50 dark:text-slate-500 dark:hover:text-slate-300"
        >
          Disconnect Whoop
        </button>
      </div>
      {err && <p className="px-1 text-sm text-rose-600 dark:text-rose-400">{err}</p>}
    </>
  )
}

function updatedLabel(ms: number): string {
  if (!ms) return 'Not updated yet'
  const d = new Date(ms)
  const day = todayKey(d) === todayKey() ? '' : `${relativeDay(todayKey(d))} `
  return `Updated ${day}${formatClock(d)}`
}

/** A day label for Whoop's dates (full times from the server) when they aren't today. */
function fromDay(date: string | undefined): string | null {
  const day = dayKeyOf(date)
  if (!day || day === todayKey()) return null
  return `From ${relativeDay(day).toLowerCase()}`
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
    <Card title="Recovery" icon={<HeartPulse size={16} className="text-rose-500" />} action={from && <span className="text-xs text-slate-400">{from}</span>}>
      {r && band ? (
        <div className="flex items-center gap-4">
          <Ring value={r.score / 100} size={92} stroke={9} color={BAND_RING[band]}>
            <span className={cx('text-2xl font-bold tabular-nums', BAND_TEXT[band])}>
              {Math.round(r.score)}
              <span className="text-sm font-semibold">%</span>
            </span>
          </Ring>
          <dl className="min-w-0 flex-1 space-y-1 text-sm">
            <Stat label="HRV" value={`${intFmt.format(r.hrv)} ms`} />
            <Stat label="Resting HR" value={`${intFmt.format(r.rhr)} bpm`} />
            {r.spo2 != null && <Stat label="SpO₂" value={`${pctFmt.format(r.spo2)}%`} />}
            {r.skinTemp != null && <Stat label="Skin temp" value={`${r.skinTemp.toFixed(1)} °C`} />}
          </dl>
        </div>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">No recovery yet. It shows once Whoop has scored your sleep.</p>
      )}
    </Card>
  )
}

function SleepCard({ data }: { data: WhoopSummary }) {
  const s = data.sleep
  const from = fromDay(s?.date)
  return (
    <Card title="Sleep" icon={<Moon size={16} className="text-violet-500" />} action={from && <span className="text-xs text-slate-400">{from}</span>}>
      {s ? (
        <>
          <p className="text-3xl leading-tight font-bold tabular-nums">{formatHours(s.hours)}</p>
          {s.performance != null && (
            <div className="mt-2">
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Performance</span>
                <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-200">{pctFmt.format(s.performance)}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.min(100, Math.max(0, s.performance))}%` }} />
              </div>
            </div>
          )}
          <dl className="mt-2 space-y-1 text-sm">
            {s.needHours != null && <Stat label="Needed" value={formatHours(s.needHours)} />}
            {s.efficiency != null && <Stat label="Efficiency" value={`${pctFmt.format(s.efficiency)}%`} />}
          </dl>
        </>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">No sleep recorded yet.</p>
      )}
    </Card>
  )
}

function StrainCard({ data }: { data: WhoopSummary }) {
  const s = data.strain
  return (
    <Card title="Strain today" icon={<Flame size={16} className="text-sky-500" />}>
      {s ? (
        <div className="flex items-center gap-4">
          <Ring value={s.score / 21} size={92} stroke={9} color="text-sky-500">
            <span className="text-2xl font-bold tabular-nums">{formatStrain(s.score)}</span>
          </Ring>
          <dl className="min-w-0 flex-1 space-y-1 text-sm">
            <Stat label="Out of" value="21" />
            {s.kcal != null && <Stat label="Calories" value={`${intFmt.format(s.kcal)} kcal`} />}
            {s.avgHr != null && <Stat label="Avg HR" value={`${intFmt.format(s.avgHr)} bpm`} />}
          </dl>
        </div>
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">No strain yet today.</p>
      )}
    </Card>
  )
}

function WorkoutsCard({ data }: { data: WhoopSummary }) {
  const now = useNow(60_000)
  return (
    <Card title="Recent Whoop workouts" icon={<Activity size={16} className="text-rose-500" />}>
      {data.workouts.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">No workouts recorded lately.</p>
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
                    {w.avgHr ? ` · avg ${intFmt.format(w.avgHr)} bpm` : ''}
                    {w.kcal ? ` · ${intFmt.format(w.kcal)} kcal` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-right">
                  <span className="block text-lg leading-tight font-bold text-sky-600 tabular-nums dark:text-sky-400">{formatStrain(w.strain)}</span>
                  <span className="block text-[11px] text-slate-400 dark:text-slate-500">strain</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

/* ---------- Bedtime reminder (a synced setting; the reminder itself is built centrally) ---------- */

const LEADS = [
  { value: '0', label: 'At bedtime' },
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
  { value: '60', label: '1 hour' },
]

function BedtimeCard({ go }: { go: Go }) {
  const [prefs, setPrefs] = usePref<ReminderPrefs>('reminders', DEFAULT_REMINDER_PREFS)
  const on = !!prefs.bedtime
  const lead = String(prefs.bedtimeLead)
  return (
    <Card
      title="Bedtime"
      icon={<BedDouble size={16} className="text-violet-500" />}
      action={<Toggle checked={on} onChange={(v) => void setPrefs({ bedtime: v ? '23:00' : '' })} label="Bedtime reminder" />}
    >
      <p className="text-sm text-slate-500 dark:text-slate-400">
        You’ll get a wind-down reminder (needs reminders on in{' '}
        <button type="button" onClick={() => go('settings')} className="font-medium text-accent-600 hover:underline dark:text-accent-400">
          Settings
        </button>
        ).
      </p>
      {on && (
        <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-3">
          <div className="w-36">
            <Field label="Bedtime">
              <input
                type="time"
                className="field"
                value={prefs.bedtime}
                onChange={(e) => e.target.value && void setPrefs({ bedtime: e.target.value })}
              />
            </Field>
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Remind me</span>
            <Segmented value={lead} onChange={(v) => void setPrefs({ bedtimeLead: Number(v) })} options={LEADS} />
          </div>
          <p className="w-full text-xs text-slate-400 dark:text-slate-500">
            Reminder at {formatTime(windDownTime(prefs.bedtime, prefs.bedtimeLead))}, every night.
          </p>
        </div>
      )}
    </Card>
  )
}
