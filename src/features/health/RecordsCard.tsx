import { format } from 'date-fns'
import { Trophy } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button, Card, Sheet } from '../../components/ui'
import { fromKey } from '../../lib/dates'
import type { Workout } from '../../types'
import { LineChart } from './MiniCharts'
import { exerciseProgress, personalRecords, type ExerciseRecord } from './progress'
import { formatKg } from './workouts'

const kgFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const short = (key: string) => format(fromKey(key), 'd MMM')

/** Personal records per exercise; tap one for its progress over time. */
export function RecordsCard({ workouts }: { workouts: Workout[] }) {
  const records = useMemo(() => personalRecords(workouts), [workouts])
  const [shown, setShown] = useState(6)
  const [open, setOpen] = useState<ExerciseRecord | null>(null)
  if (records.length === 0) {
    return (
      <Card title="Records" icon={<Trophy size={16} className="text-amber-500" />}>
        <p className="text-sm text-slate-500 dark:text-slate-400">Once you’ve logged a workout, your best set for each exercise shows here, with a chart of your progress.</p>
      </Card>
    )
  }
  return (
    <Card title="Records" icon={<Trophy size={16} className="text-amber-500" />}>
      <ul className="-my-1 divide-y divide-slate-100 dark:divide-slate-800">
        {records.slice(0, shown).map((r) => (
          <li key={r.key}>
            <button type="button" onClick={() => setOpen(r)} className="flex w-full items-center gap-3 py-2 text-left">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.exercise}</span>
                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                  {r.workouts} workout{r.workouts === 1 ? '' : 's'}
                  {r.bestE1rm && r.bestE1rm.reps > 1 && ` · est. max ${formatKg(r.bestE1rm.value)}`}
                </span>
              </span>
              <span className="shrink-0 text-right font-semibold tabular-nums">
                {r.best ? `${r.best.reps} × ${formatKg(r.best.weight)}` : r.mostReps ? `${r.mostReps.reps} reps` : '–'}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {records.length > shown && (
        <Button size="sm" variant="ghost" className="mt-2 w-full" onClick={() => setShown((n) => n + 10)}>
          Show more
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
          {record.best && <Stat label="Heaviest" value={`${record.best.reps} × ${formatKg(record.best.weight)}`} sub={short(record.best.date)} />}
          {record.bestE1rm && <Stat label="Estimated max" value={formatKg(record.bestE1rm.value)} sub={`from ${record.bestE1rm.reps} × ${kgFmt.format(record.bestE1rm.weight)}`} />}
          {record.mostReps && <Stat label="Most reps" value={`${record.mostReps.reps}`} sub={short(record.mostReps.date)} />}
          <Stat label="Workouts" value={String(record.workouts)} sub={`last ${short(record.lastDate)}`} />
        </dl>
        {points.length >= 2 ? (
          <div>
            <p className="text-sm font-semibold">
              {weighted ? 'Estimated one-rep max' : 'Most reps in a set'}
              {change !== null && change !== 0 && (
                <span className={change > 0 ? 'ml-2 text-emerald-600 dark:text-emerald-400' : 'ml-2 text-slate-500 dark:text-slate-400'}>
                  {change > 0 ? '+' : ''}
                  {weighted ? formatKg(Math.round(change * 10) / 10) : `${change} reps`}
                </span>
              )}
            </p>
            <LineChart
              data={data}
              format={(n) => (weighted ? kgFmt.format(n) : String(Math.round(n)))}
              label={short}
              color="text-amber-500"
              selected={selected}
              onSelect={setSelected}
            />
            {sel && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {short(sel.date)}: {weighted ? `est. max ${formatKg(sel.e1rm)}, heaviest ${formatKg(sel.top)}` : `${sel.reps} reps`}
                {sel.volume > 0 && ` · ${kgFmt.format(sel.volume)} kg lifted`}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">Log it in another workout to see your progress over time.</p>
        )}
        {weighted && <p className="text-xs text-slate-400 dark:text-slate-500">The estimated max is worked out from your sets (weight × (1 + reps ÷ 30)). It’s a guide, not a test.</p>}
      </div>
    </Sheet>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-slate-800/60">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
      {sub && <dd className="text-[11px] text-slate-400 dark:text-slate-500">{sub}</dd>}
    </div>
  )
}
