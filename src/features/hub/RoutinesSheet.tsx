import { ArrowDown, ArrowUp, ChevronRight, Flame, ListTodo, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Square } from '../../components/Square'
import { removeWithUndo } from '../../components/Toast'
import { Button, CheckCircle, ColorPicker, Empty, Field, IconButton, Segmented, Sheet, Skeleton, cx } from '../../components/ui'
import { formatNumber, msg, t, tn } from '../../i18n'
import { DOT } from '../../lib/colors'
import { todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useNow } from '../../lib/hooks'
import type { ColorName, Routine, RoutineLog } from '../../types'
import type { SquareProps } from '../types'
import { celebrate } from './celebrate'
import { ROUTINE_EXAMPLES, WHEN_LABEL, doneSteps, dueRoutine, inWindow, progressOf, routineStreak } from './routines'
import { openSheet } from './sheetStore'
import { resetRoutineDay, saveRoutine, tickStep, useRoutineLogs, useRoutineLogsOn, useRoutines, type RoutineInput } from './store'

/* Routines: morning and evening checklists you tick through, with a streak. */

export const ROUTINE_LOOK = { title: msg('Routines'), icon: ListTodo, tone: 'bg-teal-500' }

type View = { mode: 'list' } | { mode: 'run'; id: string } | { mode: 'edit'; id?: string; example?: number }

async function tick(r: Routine, today: string, i: number) {
  if (await tickStep(r, today, i)) celebrate({ message: t('{name}: all done', { name: r.name }) })
}

/** The Routines sheet: the list, running one, or editing one. */
export function RoutinesSheet({ open, onClose, runId }: { open: boolean; onClose: () => void; runId?: string }) {
  const routines = useRoutines()
  const now = useNow(60_000)
  const today = todayKey(now)
  const logs = useRoutineLogsOn(today)
  const [view, setView] = useState<View>({ mode: 'list' })
  const [openedFor, setOpenedFor] = useState<string | null>(null)
  if (open && openedFor !== (runId ?? '')) {
    setOpenedFor(runId ?? '')
    setView(runId ? { mode: 'run', id: runId } : { mode: 'list' })
  }
  if (!open && openedFor !== null) setOpenedFor(null)

  const current = view.mode !== 'list' && view.id ? routines?.find((r) => r.id === view.id) : undefined
  // Back to the list, or closed if the sheet was opened straight into a routine.
  const back = () => (runId ? onClose() : setView({ mode: 'list' }))

  if (view.mode === 'edit' && (!view.id || current)) {
    return (
      <RoutineEditor
        key={view.id ?? `new-${view.example ?? ''}`}
        open={open}
        routine={current}
        example={view.example}
        today={today}
        onClose={onClose}
        onDone={(id) => setView(id ? { mode: 'run', id } : { mode: 'list' })}
      />
    )
  }
  if (view.mode === 'run' && current) {
    return <RoutineRun open={open} routine={current} log={logs.find((l) => l.routineId === current.id)} today={today} onClose={onClose} onBack={back} onEdit={() => setView({ mode: 'edit', id: current.id })} />
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('Routines')}
      footer={
        <>
          <span />
          <Button variant="primary" onClick={() => setView({ mode: 'edit' })}>
            <Plus size={16} /> {t('New routine')}
          </Button>
        </>
      }
    >
      {!routines ? (
        <div className="space-y-3">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : routines.length === 0 ? (
        <>
          <Empty icon={<ListTodo size={40} />} title={t('No routines yet')}>
            {t('Short checklists for your morning or evening. Tick through them each day and build a streak; the right one shows on your hub at the right time.')}
          </Empty>
          <div className="flex flex-wrap justify-center gap-2">
            {ROUTINE_EXAMPLES.map((ex, i) => (
              <Button key={ex.name} size="sm" onClick={() => setView({ mode: 'edit', example: i })}>
                {t('Start from “{name}”', { name: t(ex.name) })}
              </Button>
            ))}
          </div>
        </>
      ) : (
        <ul className="-mx-4 divide-y divide-slate-100 dark:divide-slate-800">
          {routines.map((r) => {
            const p = progressOf(r, logs.find((l) => l.routineId === r.id))
            return (
              <li key={r.id} className="animate-enter">
                <button type="button" onClick={() => setView({ mode: 'run', id: r.id })} className="flex w-full items-center gap-3 px-4 py-3 text-start transition active:bg-slate-50 dark:active:bg-slate-800/60">
                  <span className={cx('h-9 w-1 shrink-0 rounded-full', DOT[r.color])} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.name}</span>
                    <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                      {t(WHEN_LABEL[r.when])} · {p.complete ? t('done today ✓') : t('{done} of {total} today', { done: p.done, total: p.total })}
                    </span>
                  </span>
                  <StreakFor routine={r} today={today} />
                  <ChevronRight size={18} className="shrink-0 text-slate-300 rtl:-scale-x-100 dark:text-slate-600" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Sheet>
  )
}

function StreakFor({ routine, today }: { routine: Routine; today: string }) {
  const logs = useRoutineLogs(routine.id)
  const n = routineStreak(routine, logs, today)
  if (n < 1) return null
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold text-orange-600 tabular-nums dark:text-orange-400" title={tn(n, '{n} day in a row', '{n} days in a row')}>
      <Flame size={12} fill="currentColor" /> {formatNumber(n)}
    </span>
  )
}

function RoutineRun({
  open,
  routine: r,
  log,
  today,
  onClose,
  onBack,
  onEdit,
}: {
  open: boolean
  routine: Routine
  log?: RoutineLog
  today: string
  onClose: () => void
  onBack: () => void
  onEdit: () => void
}) {
  const done = new Set(doneSteps(r, log))
  const p = progressOf(r, log)
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={r.name}
      footer={
        <>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={onEdit}>
              <Pencil size={14} /> {t('Edit')}
            </Button>
            {p.done > 0 && (
              <Button variant="ghost" size="sm" onClick={() => void resetRoutineDay(r, today)}>
                <RotateCcw size={14} /> {t('Start over')}
              </Button>
            )}
          </div>
          <Button variant="primary" onClick={onBack}>
            {t('Done')}
          </Button>
        </>
      }
    >
      <div className="mb-3 flex items-center justify-between gap-2 text-sm text-slate-500 dark:text-slate-400">
        <span>
          {t(WHEN_LABEL[r.when])} · {t('{done} of {total}', { done: p.done, total: p.total })}
        </span>
        <StreakFor routine={r} today={today} />
      </div>
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div className={cx('h-full rounded-full transition-[width] duration-500 ease-out', DOT[r.color])} style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%` }} />
      </div>
      {r.steps.length === 0 ? (
        <Empty title={t('No steps yet')}>{t('Tap Edit to add the steps of this routine.')}</Empty>
      ) : (
        <ul className="-mx-2">
          {r.steps.map((s, i) => (
            <li key={`${i}-${s}`}>
              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  haptic()
                  void tick(r, today, i)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    void tick(r, today, i)
                  }
                }}
                className="flex w-full cursor-pointer items-start gap-3 rounded-xl px-2 py-2.5 text-start transition outline-none select-none focus-visible:ring-2 focus-visible:ring-accent-500 active:bg-slate-100 dark:active:bg-slate-800"
              >
                <CheckCircle checked={done.has(i)} onToggle={() => void tick(r, today, i)} label={done.has(i) ? t('Untick {step}', { step: s }) : t('Tick {step}', { step: s })} />
                <span className={cx('text-[15px] leading-snug transition', done.has(i) && 'text-slate-400 line-through dark:text-slate-500')}>{s}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {p.complete && <p className="animate-enter mt-4 rounded-xl bg-emerald-50 px-3 py-2 text-center text-sm font-medium text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">{t('All done for today. Nice one.')}</p>}
    </Sheet>
  )
}

function RoutineEditor({
  open,
  routine,
  example,
  today,
  onClose,
  onDone,
}: {
  open: boolean
  routine?: Routine
  example?: number
  today: string
  onClose: () => void
  onDone: (id?: string) => void
}) {
  // An example is in English (msg) until picked: it's saved in the language it was shown in.
  const ex = example !== undefined ? ROUTINE_EXAMPLES[example] : undefined
  const start = routine ?? (ex ? { ...ex, name: t(ex.name), steps: ex.steps.map((s) => t(s)) } : undefined)
  const [draft, setDraft] = useState<RoutineInput>(() => ({
    name: start?.name ?? '',
    when: start?.when ?? (new Date().getHours() < 14 ? 'morning' : 'evening'),
    steps: start?.steps ?? [],
    color: routine?.color ?? (start?.when === 'evening' ? 'violet' : 'amber'),
  }))
  const [step, setStep] = useState('')
  const [error, setError] = useState('')
  const set = (patch: Partial<RoutineInput>) => setDraft((d) => ({ ...d, ...patch }))
  const setSteps = (steps: string[]) => set({ steps })
  const addStep = () => {
    if (!step.trim()) return
    setSteps([...draft.steps, step.trim()])
    setStep('')
  }
  const move = (i: number, by: number) => {
    const j = i + by
    if (j < 0 || j >= draft.steps.length) return
    const next = [...draft.steps]
    ;[next[i], next[j]] = [next[j], next[i]]
    setSteps(next)
  }
  async function save() {
    const steps = [...draft.steps, step].map((s) => s.trim()).filter(Boolean)
    if (!draft.name.trim()) return setError(t('Give it a name.'))
    if (steps.length === 0) return setError(t('Add at least one step.'))
    const saved = await saveRoutine({ ...draft, steps }, routine?.id, today)
    haptic()
    onDone(saved.id)
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={routine ? t('Edit routine') : t('New routine')}
      footer={
        <>
          {routine ? (
            <Button
              variant="danger"
              onClick={() => {
                void removeWithUndo('routines', routine.id, t('“{title}” deleted', { title: routine.name }))
                onDone()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => onDone()}>
              {t('Cancel')}
            </Button>
          )}
          <Button variant="primary" onClick={() => void save()}>
            {t('Save')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t('Name')}>
          <input className="field" value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder={t('Morning routine')} autoFocus={!start} />
        </Field>
        <Field label={t('When')}>
          <div>
            <Segmented
              value={draft.when}
              onChange={(when) => set({ when })}
              options={[
                { value: 'morning', label: t(WHEN_LABEL.morning) },
                { value: 'evening', label: t(WHEN_LABEL.evening) },
                { value: 'any', label: t(WHEN_LABEL.any) },
              ]}
            />
          </div>
        </Field>
        <p className="-mt-2 text-xs text-slate-500 dark:text-slate-400">
          {draft.when === 'morning'
            ? t('Shows on your hub from 4am until noon.')
            : draft.when === 'evening'
              ? t('Shows on your hub from 6pm.')
              : t('Open it from Routines whenever you like.')}
        </p>
        <Field label={t('Colour')}>
          <ColorPicker value={draft.color} onChange={(color: ColorName) => set({ color })} />
        </Field>
        <div>
          <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t('Steps')}</p>
          {draft.steps.length > 0 && (
            <ol className="mb-2 space-y-1">
              {draft.steps.map((s, i) => (
                <li key={i} className="animate-enter flex items-center gap-1">
                  <span className="w-5 shrink-0 text-end text-xs text-slate-400 tabular-nums">{formatNumber(i + 1)}</span>
                  <input
                    className="field min-w-0 flex-1 py-1.5"
                    value={s}
                    aria-label={t('Step {n}', { n: i + 1 })}
                    onChange={(e) => setSteps(draft.steps.map((x, k) => (k === i ? e.target.value : x)))}
                  />
                  <IconButton label={t('Move up')} className="h-8 w-8 shrink-0 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp size={15} />
                  </IconButton>
                  <IconButton label={t('Move down')} className="h-8 w-8 shrink-0 disabled:opacity-30" disabled={i === draft.steps.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown size={15} />
                  </IconButton>
                  <IconButton label={t('Remove step')} className="h-8 w-8 shrink-0" onClick={() => setSteps(draft.steps.filter((_, k) => k !== i))}>
                    <X size={15} />
                  </IconButton>
                </li>
              ))}
            </ol>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              addStep()
            }}
          >
            <input className="field min-w-0 flex-1" value={step} onChange={(e) => setStep(e.target.value)} placeholder={t('Add a step, e.g. “Glass of water”')} enterKeyHint="enter" aria-label={t('New step')} />
            <Button type="submit" disabled={!step.trim()}>
              <Plus size={16} /> {t('Add')}
            </Button>
          </form>
        </div>
        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      </div>
    </Sheet>
  )
}

/** The Routines square: the routine whose time it is (or the first), with progress. Opens the sheet. */
export function RoutinesSquare({ now, size = 'small' }: SquareProps) {
  const routines = useRoutines()
  const today = todayKey(now)
  const logs = useRoutineLogsOn(today)
  const mins = now.getHours() * 60 + now.getMinutes()
  const r = routines ? (dueRoutine(routines, logs, now) ?? routines.find((x) => inWindow(x.when, mins)) ?? routines[0]) : undefined
  const log = r ? logs.find((l) => l.routineId === r.id) : undefined
  const p = r ? progressOf(r, log) : null
  const done = new Set(r ? doneSteps(r, log) : [])
  const open = () => openSheet({ kind: 'routines', runId: r?.id })
  const stepsShown = size === 'large' ? 7 : size === 'wide' ? 2 : 0

  return (
    <Square head={ROUTINE_LOOK} onOpen={open} size={size} meta={r && p ? `${formatNumber(p.done)}/${formatNumber(p.total)}` : undefined}>
      {!routines ? (
        <div className="space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ) : !r || !p ? (
        <>
          <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">{t('Morning and evening checklists you tick through.')}</p>
          <span className="mt-auto inline-flex w-fit items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
            <Plus size={12} /> {t('Set one up')}
          </span>
        </>
      ) : (
        <>
          <p className="truncate text-[15px] leading-snug font-semibold">{r.name}</p>
          <p className="truncate text-xs text-slate-500 dark:text-slate-400">{p.complete ? t('Done today ✓') : (r.steps.find((_, i) => !done.has(i)) ?? '')}</p>
          {stepsShown > 0 && (
            <ul className="mt-2 min-h-0 space-y-1 overflow-hidden">
              {r.steps.slice(0, stepsShown).map((s, i) => (
                <li key={`${i}-${s}`} className="flex items-center gap-2">
                  <CheckCircle checked={done.has(i)} onToggle={() => void tick(r, today, i)} label={done.has(i) ? t('Untick {step}', { step: s }) : t('Tick {step}', { step: s })} />
                  <span className={cx('min-w-0 truncate text-[13px]', done.has(i) && 'text-slate-400 line-through dark:text-slate-500')}>{s}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-auto h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className={cx('h-full rounded-full transition-[width] duration-500 ease-out', DOT[r.color])} style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%` }} />
          </div>
        </>
      )}
    </Square>
  )
}
