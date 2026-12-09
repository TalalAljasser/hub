import { Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Card, Sheet } from '../../components/ui'
import { formatDateFns, formatNumber, t, tn } from '../../i18n'
import { fromKey } from '../../lib/dates'
import type { Workout } from '../../types'
import { formatKg } from './format'
import { LineChart } from './MiniCharts'
import { exerciseProgress, personalRecords, type ExerciseRecord } from './progress'

const oneDecimal = (n: number) => formatNumber(n, { maximumFractionDigits: 1 })
const short = (key: string) => formatDateFns(fromKey(key), 'd MMM')
/** "8 × 60 kg" */
const setText = (reps: number, kg: string) => `${formatNumber(reps)} × ${kg}`

/** Personal records per exercise; tap one for its progress over time. */
export function RecordsCard({ workouts }: { workouts: Workout[] }) {
  const records = useMemo(() => personalRecords(workouts), [workouts])
  const [shown, setShown] = useState(6)
  const [open, setOpen] = useState<ExerciseRecord | null>(null)
  if (records.length === 0) {
    return (
      <Card title={t('Records')} icon={<Trophy size={16} className="text-amber-500" />}>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('Once you’ve logged a workout, your best set for each exercise shows here, with a chart of your progress.')}</p>
      </Card>
    )
  }
  return (
    <Card title={t('Records')} icon={<Trophy size={16} className="text-amber-500" />}>
      <ul className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
        {records.slice(0, shown).map((r) => (
          <li key={r.key}>
            <button type="button" onClick={() => setOpen(r)} className="flex w-full items-center gap-3 py-2 text-start">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.exercise}</span>
                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                  {tn(r.workouts, '{n} workout', '{n} workouts')}
                  {r.bestE1rm && r.bestE1rm.reps > 1 && ` · ${t('est. max {max}', { max: formatKg(r.bestE1rm.value) })}`}
                </span>
              </span>
              <span className="shrink-0 text-end font-semibold tabular-nums">
                {r.best ? setText(r.best.reps, formatKg(r.best.weight)) : r.mostReps ? tn(r.mostReps.reps, '{n} reps', '{n} reps') : '–'}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {records.length > shown && (
        <Button size="sm" variant="ghost" className="mt-2 w-full" onClick={() => setShown((n) => n + 10)}>
          {t('Show more')}
        </Button>
      )}
      {open && <ProgressSheet record={open} workouts={workouts} onClose={() => setOpen(null)} />}
    </Card>
  )
}

function ProgressSheet({ record, workouts, onClose }: { record: ExerciseRecord; workouts: Workout[]; onClose: () => void }) {
  const points = useMemo(() => exerciseProgress(workouts, record.exercise).slice(-24), [workouts, record.exercise])
  const weighted = points.some((p) => p.e1rm > 0)
  const [selected, setSelected] = useState<string | null>(null)
  const sel = points.find((p) => p.date === selected) ?? points[points.length - 1]
  const data = points.map((p) => ({ key: p.date, value: weighted ? p.e1rm || null : p.reps }))
  const first = data.find((d) => d.value !== null)?.value
  const last = [...data].reverse().find((d) => d.value !== null)?.value
  const change = first !== undefined && last !== undefined && first !== null && last !== null ? last - first : null

  return (
    <Sheet open onClose={onClose} title={record.exercise}>
      <div className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {record.best && <Stat label={t('Heaviest')} value={setText(record.best.reps, formatKg(record.best.weight))} sub={short(record.best.date)} />}
          {record.bestE1rm && (
            <Stat label={t('Estimated max')} value={formatKg(record.bestE1rm.value)} sub={t('from {set}', { set: setText(record.bestE1rm.reps, oneDecimal(record.bestE1rm.weight)) })} />
          )}
          {record.mostReps && <Stat label={t('Most reps')} value={formatNumber(record.mostReps.reps)} sub={short(record.mostReps.date)} />}
          <Stat label={t('Workouts')} value={formatNumber(record.workouts)} sub={t('last {date}', { date: short(record.lastDate) })} />
        </dl>
        {points.length >= 2 ? (
          <div>
            <p className="text-sm font-semibold">
              {weighted ? t('Estimated one-rep max') : t('Most reps in a set')}
              {change !== null && change !== 0 && (
                <span className={change > 0 ? 'ms-2 text-emerald-600 dark:text-emerald-400' : 'ms-2 text-slate-500 dark:text-slate-400'}>
                  {change > 0 ? '+' : ''}
                  {weighted ? formatKg(Math.round(change * 10) / 10) : tn(change, '{n} reps', '{n} reps')}
                </span>
              )}
            </p>
            <LineChart
              data={data}
              format={(n) => (weighted ? oneDecimal(n) : formatNumber(Math.round(n)))}
              label={short}
              color="text-amber-500"
              selected={selected}
              onSelect={setSelected}
            />
            {sel && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {weighted
                  ? t('{date}: est. max {max}, heaviest {top}', { date: short(sel.date), max: formatKg(sel.e1rm), top: formatKg(sel.top) })
                  : tn(sel.reps, '{date}: {n} reps', '{date}: {n} reps', { date: short(sel.date) })}
                {sel.volume > 0 && ` · ${t('{weight} lifted', { weight: formatKg(sel.volume, 1) })}`}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('Log it in another workout to see your progress over time.')}</p>
        )}
        {weighted && <p className="text-xs text-slate-400 dark:text-slate-500">{t('The estimated max is worked out from your sets (weight × (1 + reps ÷ 30)). It’s a guide, not a test.')}</p>}
      </div>
    </Sheet>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
      {sub && <dd className="text-xs text-slate-400 dark:text-slate-500">{sub}</dd>}
    </div>
  )
}
