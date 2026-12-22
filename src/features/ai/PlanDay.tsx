import { CalendarClock, Moon, Sparkles, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from '../../db'
import { toast } from '../../components/Toast'
import { Button, Empty, Sheet, cx } from '../../components/ui'
import { t, tn } from '../../i18n'
import { aiJson } from '../../lib/ai'
import { formatTime, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { Task } from '../../types'
import { planPatch } from '../tasks/logic'
import { clip } from './context'
import { gatherPlan, type PlanData } from './gather'
import { AiNotReady, ErrorNote, Thinking } from './parts'
import { fitPlan, hhmm, lengthWords, timeline, type PlannedBlock } from './plan'
import { aiErrorText, useAiState } from './status'

interface Plan {
  data: PlanData
  blocks: PlannedBlock[]
  note: string
}

const KIND_STYLE = {
  event: 'border-s-sky-500 bg-sky-50/60 text-slate-700 dark:bg-sky-500/10 dark:text-slate-200',
  prayer: 'border-s-violet-500 bg-violet-50/60 text-slate-700 dark:bg-violet-500/10 dark:text-slate-200',
  task: 'border-s-accent-500 bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100',
}

/** Plan my day: Claude fits today's open tasks into the free gaps around events, classes and prayers. */
export function PlanDaySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const state = useAiState(open)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [blank, setBlank] = useState<PlanData['reason']>('')
  const [busy, setBusy] = useState<'plan' | 'save' | null>(null)
  const [error, setError] = useState('')
  const started = useRef(false)

  const run = useCallback(async () => {
    setBusy('plan')
    setError('')
    setBlank('')
    try {
      const data = await gatherPlan(new Date())
      if (data.reason) {
        setBlank(data.reason)
        setPlan(null)
        return
      }
      const raw = await aiJson<{ blocks?: unknown; note?: unknown }>({ feature: 'plan', data: { today: data.text.slice(0, 30_000) } })
      const blocks = fitPlan(raw.blocks, data.gaps, new Set(Object.keys(data.tasks)))
      setPlan({ data, blocks, note: typeof raw.note === 'string' ? clip(raw.note, 300) : '' })
      if (!blocks.length) setError(t('Claude couldn’t fit anything into today. Try again, or free up some time.'))
    } catch (e) {
      setError(aiErrorText(e))
    } finally {
      setBusy(null)
    }
  }, [])

  // Plan straight away when opened (once per opening).
  useEffect(() => {
    if (!open) {
      started.current = false
      return
    }
    if (state !== 'ready' || started.current) return
    started.current = true
    void run()
  }, [open, state, run])

  function close() {
    if (busy === 'save') return
    setPlan(null)
    setError('')
    setBlank('')
    onClose()
  }

  async function accept() {
    if (!plan?.blocks.length) return
    setBusy('save')
    const today = todayKey()
    const now = Date.now()
    try {
      const before = new Map<string, Pick<Task, 'due' | 'dueTime'>>()
      await db.transaction('rw', db.tasks, async () => {
        for (const b of plan.blocks) {
          const cur = await db.tasks.get(plan.data.tasks[b.ref].id)
          const patch = cur && planPatch(cur, today, hhmm(b.start))
          if (!patch) continue
          await db.tasks.update(cur.id, { ...patch, updatedAt: now })
          before.set(cur.id, { due: cur.due, dueTime: cur.dueTime })
        }
      })
      const kept = plan.blocks.length - before.size
      haptic('success')
      const planned = tn(before.size, 'Planned {n} task into today.', 'Planned {n} tasks into today.')
      toast(kept ? `${planned} ${tn(kept, '{n} kept its own date.', '{n} kept their own dates.')}` : planned, {
        tone: 'success',
        undo: () =>
          db.transaction('rw', db.tasks, async () => {
            for (const [id, was] of before) await db.tasks.update(id, { due: was.due, dueTime: was.dueTime, updatedAt: Date.now() })
          }),
      })
      setBusy(null)
      close()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t save the plan. Try again.'))
      setBusy(null)
    }
  }

  const drop = (ref: string) => setPlan((p) => (p ? { ...p, blocks: p.blocks.filter((b) => b.ref !== ref) } : p))
  const rows = plan ? timeline(plan.data.busy.filter((x) => x.end > plan.data.dayStart), plan.blocks.map((b) => ({ ...b, label: plan.data.tasks[b.ref].title }))) : []
  const planned = new Set(plan?.blocks.map((b) => b.ref))
  const left = plan ? Object.entries(plan.data.tasks).filter(([ref, task]) => !planned.has(ref) && (task.due || task.status === 'doing')) : []

  return (
    <Sheet
      open={open}
      onClose={close}
      title={t('Plan my day')}
      footer={
        plan ? (
          <>
            <Button variant="ghost" onClick={() => void run()} disabled={!!busy}>
              <Sparkles size={16} /> {t('Try again')}
            </Button>
            <Button variant="primary" onClick={() => void accept()} disabled={!!busy || !plan.blocks.length}>
              <CalendarClock size={16} /> {t('Use this plan')}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="space-y-3">
        <AiNotReady state={state} />
        {busy === 'plan' && <Thinking text={t('Fitting your tasks around your day…')} />}
        {!busy && blank === 'late' && (
          <Empty icon={<Moon size={28} />} title={t('The day’s nearly over')}>
            {t('There’s no time left to plan today. Try in the morning.')}
          </Empty>
        )}
        {!busy && blank === 'no-tasks' && (
          <Empty icon={<CalendarClock size={28} />} title={t('Nothing to plan')}>
            {t('No tasks are due today without a time. Add some (or give tasks today’s date) and try again.')}
          </Empty>
        )}
        {!busy && blank === 'full' && (
          <Empty icon={<CalendarClock size={28} />} title={t('No free time left today')}>
            {t('Your events, classes and prayers fill the rest of the day.')}
          </Empty>
        )}
        {error && <ErrorNote text={error} onRetry={() => void run()} />}
        {plan && !busy && (
          <>
            {plan.note && <p className="rounded-xl bg-violet-50 px-3 py-2.5 text-sm text-violet-900 dark:bg-violet-500/10 dark:text-violet-100">{plan.note}</p>}
            <ol className="space-y-1.5">
              {rows.map((r, i) => {
                const ref = r.ref
                return (
                  <li key={`${r.kind}-${r.start}-${i}`} className="flex items-stretch gap-3">
                    <span className="w-12 shrink-0 pt-2 text-end text-xs text-slate-400 tabular-nums">{formatTime(hhmm(r.start))}</span>
                    <div className={cx('flex min-w-0 flex-1 items-center gap-2 rounded-lg border-s-4 px-3 py-2', KIND_STYLE[r.kind])}>
                      <div className="min-w-0 flex-1">
                        <p className={cx('truncate text-sm', r.kind === 'task' && 'font-medium')}>{r.label}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {[`${formatTime(hhmm(r.start))}–${formatTime(hhmm(r.end))}`, lengthWords(r.end - r.start), r.kind === 'prayer' ? t('prayer') : r.kind === 'event' ? t('in your calendar') : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      {ref && (
                        <button type="button" onClick={() => drop(ref)} aria-label={t('Leave out {name}', { name: r.label })} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700">
                          <X size={15} />
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
            {left.length > 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('Not planned today: {tasks}', { tasks: left.map(([, task]) => task.title).join(t(', ')) })}
              </p>
            )}
            <p className="text-xs text-slate-400">{t('Using the plan sets these times on the tasks, so they remind you then. You can undo it straight after.')}</p>
          </>
        )}
      </div>
    </Sheet>
  )
}
