import { Lightbulb, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Empty, PageHeader, Segmented, cx } from '../../components/ui'
import { formatNumber, isRtl, t, tn } from '../../i18n'
import { formatDate } from '../../lib/dates'
import { loggedProgress } from '../help/hints'
import { TabSkeleton } from '../help/Loading'
import { formatMoney } from '../money/format'
import { MIN_DAYS, allInsights, type Compare, type Insight, type Weekdays } from './insights'
import { useInsightData, useRecordWhoopDays } from './insightsData'

/** Life → Insights: patterns across your journal, sleep, study, spending, habits and recovery. */
export function InsightsTab({ today }: { today: string }) {
  const [range, setRange] = useState('90')
  useRecordWhoopDays()
  const data = useInsightData(today, Number(range))
  if (!data) return <TabSkeleton rows={2} grid />
  const money = (n: number) => formatMoney(n, data.currency, { whole: true })
  const insights = allInsights(data.days, money, today)
  const ranges = [
    { value: '30', label: tn(30, '{n} day', '{n} days') },
    { value: '90', label: tn(3, '{n} month', '{n} months') },
    { value: '365', label: t('Year') },
  ]

  return (
    <div>
      <PageHeader subtitle={t('Patterns in your own data')} action={<Segmented value={range} onChange={setRange} options={ranges} />} />
      {insights.length === 0 ? (
        <div className="card">
          <Empty icon={<Lightbulb size={40} />} title={t('Not enough to go on yet')}>
            {tn(
              MIN_DAYS,
              'Insights appear once there’s enough to compare: about {n} day with a mood in your journal, plus sleep, study or spending on those days.',
              'Insights appear once there’s enough to compare: about {n} days with a mood in your journal, plus sleep, study or spending on those days.',
            )}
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
          <p className="mt-4 text-center text-xs text-slate-400 dark:text-slate-500">{t('These are patterns, not proof: lots of things affect each day. More days make them more reliable.')}</p>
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
        aria-label={t('Days with a mood logged')}
        aria-valuemin={0}
        aria-valuemax={p.needed}
        aria-valuenow={p.logged}
      >
        <div className="h-full rounded-full bg-accent-500 transition-[width] duration-500" style={{ width: `${Math.max(p.ratio * 100, p.logged ? 4 : 0)}%` }} />
      </div>
      <p className="mt-1.5 text-center text-xs text-slate-500 tabular-nums dark:text-slate-400">
        {tn(p.needed, '{logged} of {n} day logged', '{logged} of {n} days logged', { logged: p.logged })}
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
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
          {tn(i.n, 'Based on {n} day', 'Based on {n} days')}
          {i.strength ? ` · ${i.strength}` : ''}
        </p>
      </div>
    </li>
  )
}

/** A mood out of 5 with one decimal ("3.4 / 5"), a whole percentage, or money. */
function formatValue(c: Compare, v: number, money: (n: number) => string): string {
  if (c.format === 'mood') {
    const value = formatNumber(Math.round(v * 10) / 10, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    return t('{value} / {max}', { value, max: 5 })
  }
  if (c.format === 'percent') return formatNumber(Math.round(v) / 100, { style: 'percent' })
  return money(v)
}

function CompareBars({ c, money }: { c: Compare; money: (n: number) => string }) {
  const fmt = (v: number) => formatValue(c, v, money)
  const rows = [c.a, c.b]
  const top = Math.max(c.a.value, c.b.value)
  return (
    <div className="space-y-2" role="img" aria-label={`${c.a.label}: ${fmt(c.a.value)}. ${c.b.label}: ${fmt(c.b.value)}.`}>
      {rows.map((r) => (
        <div key={r.label}>
          <div className="mb-0.5 flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              {r.label} <span className="text-slate-400">· {tn(r.n, '{n} day', '{n} days')}</span>
            </span>
            <span className="font-medium tabular-nums">{fmt(r.value)}</span>
          </div>
          {/* Bars grow from the start of the line: mirrored right to left. */}
          <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="h-2 w-full overflow-visible rtl:-scale-x-100" aria-hidden>
            <rect x="0" y="0" width="100" height="6" rx="3" className="fill-slate-100 dark:fill-slate-800" />
            <rect x="0" y="0" width={Math.max(2, (r.value / (c.max || 1)) * 100)} height="6" rx="3" className={cx(r.value === top ? 'fill-accent-500' : 'fill-slate-300 dark:fill-slate-600')} />
          </svg>
        </div>
      ))}
    </div>
  )
}

/** Monday to Sunday in the app's language (1 January 2024 was a Monday). */
const weekday = (i: number, style: 'narrow' | 'long') => formatDate(new Date(2024, 0, 1 + i), { weekday: style })

function WeekBars({ w, money }: { w: Weekdays; money: (n: number) => string }) {
  const max = Math.max(...w.values.map((v) => v ?? 0), 1)
  const H = 60
  // Monday sits at the start of the line: on the right in right-to-left languages.
  const slot = (i: number) => (isRtl ? 6 - i : i)
  return (
    <svg viewBox="0 0 140 78" className="h-28 w-full" role="img" aria-label={w.values.map((v, i) => `${weekday(i, 'long')}: ${v === null ? t('no data') : money(v)}`).join(isRtl ? '، ' : ', ')}>
      {w.values.map((v, i) => {
        const h = v ? Math.max(2, (v / max) * H) : 2
        return (
          <g key={i}>
            <rect x={slot(i) * 20 + 3} y={H - h} width="14" height={h} rx="3" className={cx(i === w.high ? 'fill-accent-500' : i === w.low ? 'fill-slate-200 dark:fill-slate-700' : 'fill-slate-300 dark:fill-slate-600')} />
            <text x={slot(i) * 20 + 10} y="75" textAnchor="middle" className="fill-slate-400 text-[9px]">
              {weekday(i, 'narrow')}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
