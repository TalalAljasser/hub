import { format, subDays } from 'date-fns'
import { Footprints, HeartPulse, Moon, Scale } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Card } from '../../components/ui'
import { fromKey, toKey, todayKey } from '../../lib/dates'
import { useNow } from '../../lib/hooks'
import type { HealthDay } from '../../types'
import { average, series, weightChange, type HealthField } from './appleHealth'
import { pullHealthIfDue, useAppleHealthPrefs } from './appleHealthApi'
import { AppleHealthCard } from './AppleHealthCard'
import { useHealthDays } from './data'
import { BarChart, LineChart } from './MiniCharts'
import { formatHours } from './recovery'

const intFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const kgFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const short = (key: string) => format(fromKey(key), 'd MMM')

/** Apple Health: steps and weight over time, and the latest of the rest. */
export function BodyView() {
  const now = useNow(60_000)
  const today = todayKey(now)
  const days = useHealthDays(toKey(subDays(now, 40)))
  const [prefs, , loaded] = useAppleHealthPrefs()

  useEffect(() => {
    if (prefs.on) void pullHealthIfDue()
  }, [prefs.on])

  return (
    <div className="space-y-4">
      {loaded && <AppleHealthCard key={String(prefs.on)} startOpen={!days.length} />}
      {days.length > 0 && (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <StepsCard days={days} today={today} />
          <WeightCard days={days} today={today} />
          <LatestCard days={days} />
        </div>
      )}
    </div>
  )
}

function StepsCard({ days, today }: { days: HealthDay[]; today: string }) {
  const [selected, setSelected] = useState<string | null>(null)
  const data = series(days, 'steps', today, 14)
  const avg = average(data.slice(-7).map((d) => d.value))
  const sel = data.find((d) => d.date === selected)
  const todays = data[data.length - 1].value
  return (
    <Card title="Steps" icon={<Footprints size={16} className="text-emerald-500" />}>
      <Headline
        value={sel ? intFmt.format(sel.value ?? 0) : todays !== null ? intFmt.format(todays) : '–'}
        sub={sel ? short(sel.date) : todays !== null ? 'today' : 'nothing today yet'}
        extra={avg !== null ? `${intFmt.format(avg)} a day this week` : undefined}
      />
      <BarChart
        data={data.map((d) => ({ key: d.date, value: d.value }))}
        format={(n) => (n >= 1000 ? `${kgFmt.format(n / 1000)}k` : intFmt.format(n))}
        label={short}
        color="text-emerald-500"
        selected={selected}
        onSelect={setSelected}
      />
    </Card>
  )
}

function WeightCard({ days, today }: { days: HealthDay[]; today: string }) {
  const [selected, setSelected] = useState<string | null>(null)
  const data = series(days, 'weightKg', today, 30)
  const points = data.filter((d) => d.value !== null)
  if (!points.length) return null
  const last = points[points.length - 1]
  const sel = data.find((d) => d.date === selected)
  const change = weightChange(data)
  return (
    <Card title="Weight" icon={<Scale size={16} className="text-sky-500" />}>
      <Headline
        value={`${kgFmt.format((sel ?? last).value ?? 0)} kg`}
        sub={short((sel ?? last).date)}
        extra={change !== null ? `${change > 0 ? '+' : ''}${kgFmt.format(change)} kg in 30 days` : undefined}
      />
      {points.length >= 2 ? (
        <LineChart data={data.map((d) => ({ key: d.date, value: d.value }))} format={kgFmt.format} label={short} color="text-sky-500" selected={selected} onSelect={setSelected} />
      ) : (
        <p className="text-sm text-slate-500 dark:text-slate-400">A chart appears after a second weigh-in.</p>
      )}
    </Card>
  )
}

function latest(days: HealthDay[], field: HealthField): { value: number; date: string } | null {
  const d = [...days].sort((a, b) => b.date.localeCompare(a.date)).find((x) => typeof x[field] === 'number')
  return d ? { value: d[field] as number, date: d.date } : null
}

function LatestCard({ days }: { days: HealthDay[] }) {
  const rhr = latest(days, 'restingHr')
  const sleep = latest(days, 'sleepHours')
  const active = latest(days, 'activeKcal')
  if (!rhr && !sleep && !active) return null
  return (
    <Card title="Latest">
      <dl className="space-y-2 text-sm">
        {active && <Row icon={<Footprints size={14} className="text-orange-500" />} label="Active energy" value={`${intFmt.format(active.value)} kcal`} date={active.date} />}
        {rhr && <Row icon={<HeartPulse size={14} className="text-rose-500" />} label="Resting heart rate" value={`${intFmt.format(rhr.value)} bpm`} date={rhr.date} />}
        {sleep && <Row icon={<Moon size={14} className="text-violet-500" />} label="Sleep" value={formatHours(sleep.value)} date={sleep.date} />}
      </dl>
    </Card>
  )
}

function Row({ icon, label, value, date }: { icon: ReactNode; label: string; value: string; date: string }) {
  return (
    <div className="flex items-center gap-2">
      {icon}
      <dt className="flex-1 text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
      <dd className="w-14 text-right text-xs text-slate-400 dark:text-slate-500">{short(date)}</dd>
    </div>
  )
}

function Headline({ value, sub, extra }: { value: string; sub: string; extra?: string }) {
  return (
    <div className="mb-2">
      <p className="flex items-baseline gap-2">
        <span className="text-2xl font-bold tabular-nums">{value}</span>
        <span className="text-sm text-slate-500 dark:text-slate-400">{sub}</span>
      </p>
      {extra && <p className="text-xs text-slate-500 dark:text-slate-400">{extra}</p>}
    </div>
  )
}
