import { Lightbulb, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Empty, PageHeader, Segmented, cx } from '../../components/ui'
import { loggedProgress } from '../help/hints'
import { TabSkeleton } from '../help/Loading'
import { formatMoney } from '../money/format'
import { MIN_DAYS, allInsights, type Compare, type Insight, type Weekdays } from './insights'
import { useInsightData, useRecordWhoopDays } from './insightsData'

const RANGES = [
  { value: '30', label: '30 days' },
  { value: '90', label: '3 months' },
  { value: '365', label: 'Year' },
]

/** Life → Insights: patterns across your journal, sleep, study, spending, habits and recovery. */
export function InsightsTab({ today }: { today: string }) {
  const [range, setRange] = useState('90')
  useRecordWhoopDays()
  const data = useInsightData(today, Number(range))
  if (!data) return <TabSkeleton rows={2} grid />
  const money = (n: number) => formatMoney(n, data.currency, { whole: true })
  const insights = allInsights(data.days, money, today)

  return (
    <div>
      <PageHeader subtitle="Patterns in your own data" action={<Segmented value={range} onChange={setRange} options={RANGES} />} />
      {insights.length === 0 ? (
        <div className="card">
          <Empty icon={<Lightbulb size={40} />} title="Not enough to go on yet">
            Insights appear once there’s enough to compare: about {MIN_DAYS} days with a mood in your journal, plus sleep, study or spending on those days.
          </Empty>
          <MoodProgress logged={data.moods} />
        </div>
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2">
            {insights.map((i) => (
              <InsightCard key={i.id} insight={i} money={money} />
            ))}
          </ul>
          <p className="mt-4 text-center text-xs text-slate-400 dark:text-slate-500">These are patterns, not proof: lots of things affect each day. More days make them more reliable.</p>
        </>
      )}
    </div>
  )
}

/** "3 of 10 days logged", with a bar: how close the journal is to the first insights. */
function MoodProgress({ logged }: { logged: number }) {
  const p = loggedProgress(logged, MIN_DAYS)
  return (
    <div className="mx-auto -mt-5 max-w-xs px-4 pb-8">
      <div
        className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
        role="progressbar"
        aria-label="Days with a mood logged"
        aria-valuemin={0}
        aria-valuemax={p.needed}
        aria-valuenow={p.logged}
      >
        <div className="h-full rounded-full bg-accent-500 transition-[width] duration-500" style={{ width: `${Math.max(p.ratio * 100, p.logged ? 4 : 0)}%` }} />
      </div>
      <p className="mt-1.5 text-center text-xs text-slate-500 tabular-nums dark:text-slate-400">
        {p.logged === 1 ? `1 of ${p.needed} days logged` : `${p.logged} of ${p.needed} days logged`}
      </p>
    </div>
  )
}

function InsightCard({ insight: i, money }: { insight: Insight; money: (n: number) => string }) {
  return (
    <li className="card flex flex-col p-4">
      <h3 className="mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
        <Sparkles size={13} className="text-accent-500" /> {i.title}
      </h3>
      <p className="mb-3 text-[15px] leading-snug font-medium">{i.sentence}</p>
      <div className="mt-auto">
        {i.chart.kind === 'compare' ? <CompareBars c={i.chart} money={money} /> : <WeekBars w={i.chart} money={money} />}
        <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
          Based on {i.n} days{i.strength ? ` · ${i.strength}` : ''}
        </p>
      </div>
    </li>
  )
}

function CompareBars({ c, money }: { c: Compare; money: (n: number) => string }) {
  const fmt = (v: number) => (c.format === 'mood' ? `${(Math.round(v * 10) / 10).toFixed(1)} / 5` : c.format === 'percent' ? `${Math.round(v)}%` : money(v))
  const rows = [c.a, c.b]
  const top = Math.max(c.a.value, c.b.value)
  return (
    <div className="space-y-2" role="img" aria-label={`${c.a.label}: ${fmt(c.a.value)}. ${c.b.label}: ${fmt(c.b.value)}.`}>
      {rows.map((r) => (
        <div key={r.label}>
          <div className="mb-0.5 flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              {r.label} <span className="text-slate-400">· {r.n} days</span>
            </span>
            <span className="font-medium tabular-nums">{fmt(r.value)}</span>
          </div>
          <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="h-2 w-full overflow-visible" aria-hidden>
            <rect x="0" y="0" width="100" height="6" rx="3" className="fill-slate-100 dark:fill-slate-800" />
            <rect x="0" y="0" width={Math.max(2, (r.value / (c.max || 1)) * 100)} height="6" rx="3" className={cx(r.value === top ? 'fill-accent-500' : 'fill-slate-300 dark:fill-slate-600')} />
          </svg>
        </div>
      ))}
    </div>
  )
}

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

function WeekBars({ w, money }: { w: Weekdays; money: (n: number) => string }) {
  const max = Math.max(...w.values.map((v) => v ?? 0), 1)
  const H = 60
  return (
    <svg viewBox="0 0 140 78" className="h-28 w-full" role="img" aria-label={w.values.map((v, i) => `${DAY_NAMES[i]}: ${v === null ? 'no data' : money(v)}`).join(', ')}>
      {w.values.map((v, i) => {
        const h = v ? Math.max(2, (v / max) * H) : 2
        return (
          <g key={i}>
            <rect x={i * 20 + 3} y={H - h} width="14" height={h} rx="3" className={cx(i === w.high ? 'fill-accent-500' : i === w.low ? 'fill-slate-200 dark:fill-slate-700' : 'fill-slate-300 dark:fill-slate-600')} />
            <text x={i * 20 + 10} y="75" textAnchor="middle" className="fill-slate-400 text-[9px]">
              {DAY_LETTERS[i]}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
