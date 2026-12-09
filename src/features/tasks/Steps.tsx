import { ChevronDown, ChevronUp, LoaderCircle, Plus, Sparkles, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Button, CheckCircle, cx } from '../../components/ui'
import { db } from '../../db'
import { t, tn } from '../../i18n'
import { AI_CONFIGURED } from '../../lib/ai'
import { haptic } from '../../lib/haptics'
import { addSteps, deleteTask, renameStep, reorderSteps, setStepDone } from '../../store'
import type { Task } from '../../types'
import { suggestSteps } from './breakdown'
import { moveInList, sortSteps } from './logic'
import { ProgressBar } from './ProgressBar'

const NONE: Task[] = []

/**
 * A task's steps, inside its sheet. Changes save straight away (not with the sheet's
 * Save). Ticking the last one calls `onAllDone`, so the sheet can offer to finish the task.
 * No <form> here: the sheet already has one, so Enter is handled by hand.
 */
export function StepsEditor({ parent, onAllDone }: { parent: Task; onAllDone: () => void }) {
  const steps = sortSteps(useLiveQuery(() => db.tasks.where('parentId').equals(parent.id).toArray(), [parent.id]) ?? NONE)
  const [text, setText] = useState('')
  const done = steps.filter((s) => s.done).length

  async function add() {
    const value = text.trim()
    if (!value) return
    setText('')
    await addSteps(parent.id, [value])
  }

  async function tick(s: Task) {
    haptic(s.done ? 'light' : 'success')
    if (await setStepDone(s, !s.done)) onAllDone()
  }

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {steps.length > 0 ? t('Steps · {done} of {total}', { done, total: steps.length }) : t('Steps')}
        </span>
      </div>
      {steps.length > 0 && <ProgressBar value={done / steps.length} className="mb-1.5" label={t('Steps done')} />}
      {steps.length > 0 && (
        <ul className="-mx-1">
          {steps.map((s, i) => (
            <li key={s.id} className="group flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <CheckCircle checked={!!s.done} onToggle={() => void tick(s)} label={t('Step {title}', { title: s.title })} />
              <input
                className={cx(
                  'min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-sm outline-none focus:bg-white focus:ring-1 focus:ring-accent-500/40 dark:focus:bg-slate-800',
                  s.done && 'text-slate-400 line-through dark:text-slate-500',
                )}
                defaultValue={s.title}
                aria-label={t('Step')}
                onBlur={(e) => {
                  const value = e.target.value.trim()
                  if (!value) e.target.value = s.title
                  else if (value !== s.title) void renameStep(s.id, value)
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  e.currentTarget.blur()
                }}
              />
              <span className="flex shrink-0 items-center text-slate-400">
                <button
                  type="button"
                  className="rounded p-1 hover:text-slate-700 disabled:opacity-30 dark:hover:text-slate-200"
                  aria-label={t('Move up')}
                  disabled={i === 0}
                  onClick={() => void reorderSteps(moveInList(steps.map((x) => x.id), s.id, -1))}
                >
                  <ChevronUp size={16} />
                </button>
                <button
                  type="button"
                  className="rounded p-1 hover:text-slate-700 disabled:opacity-30 dark:hover:text-slate-200"
                  aria-label={t('Move down')}
                  disabled={i === steps.length - 1}
                  onClick={() => void reorderSteps(moveInList(steps.map((x) => x.id), s.id, 1))}
                >
                  <ChevronDown size={16} />
                </button>
                <button type="button" className="rounded p-1 hover:text-rose-600" aria-label={t('Delete step {title}', { title: s.title })} onClick={() => void deleteTask(s.id)}>
                  <X size={16} />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="relative mt-1">
        <Plus size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          className="field py-1.5 ps-8 text-sm"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={steps.length ? t('Add another step') : t('Add a step')}
          enterKeyHint="done"
          aria-label={t('New step')}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            void add()
          }}
        />
      </div>
      {AI_CONFIGURED && <Suggest parent={parent} existing={steps.map((s) => s.title)} />}
    </div>
  )
}

/** "Suggest steps": Claude's ideas, to tick and add. Nothing is added until you say so. */
function Suggest({ parent, existing }: { parent: Task; existing: string[] }) {
  const [state, setState] = useState<{ busy: boolean; error: string; ideas: string[] | null }>({ busy: false, error: '', ideas: null })
  const [picked, setPicked] = useState<Set<number>>(new Set())

  async function ask() {
    setState({ busy: true, error: '', ideas: null })
    try {
      const ideas = await suggestSteps(parent, existing)
      setPicked(new Set(ideas.map((_, i) => i)))
      setState({ busy: false, error: ideas.length ? '' : t('No new steps to suggest.'), ideas: ideas.length ? ideas : null })
    } catch (e) {
      setState({ busy: false, error: e instanceof Error ? e.message : t('Couldn’t get suggestions.'), ideas: null })
    }
  }

  async function addPicked() {
    const ideas = state.ideas ?? []
    const n = await addSteps(
      parent.id,
      ideas.filter((_, i) => picked.has(i)),
    )
    if (n) haptic('success')
    setState({ busy: false, error: '', ideas: null })
  }

  if (state.ideas) {
    return (
      <div className="mt-2 rounded-xl border border-accent-200 bg-accent-50/60 p-2.5 dark:border-accent-500/30 dark:bg-accent-500/10">
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-accent-800 dark:text-accent-200">
          <Sparkles size={13} /> {t('Suggested steps: untick any you don’t want')}
        </p>
        <ul>
          {state.ideas.map((idea, i) => (
            <li key={i} className="flex items-center gap-2 py-1">
              <CheckCircle
                checked={picked.has(i)}
                label={idea}
                onToggle={() =>
                  setPicked((p) => {
                    const next = new Set(p)
                    if (next.has(i)) next.delete(i)
                    else next.add(i)
                    return next
                  })
                }
              />
              <span className="text-sm">{idea}</span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setState({ busy: false, error: '', ideas: null })}>
            {t('Cancel')}
          </Button>
          <Button size="sm" variant="primary" disabled={picked.size === 0} onClick={() => void addPicked()}>
            {tn(picked.size, 'Add {n} step', 'Add {n} steps')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2">
      <Button size="sm" variant="ghost" onClick={() => void ask()} disabled={state.busy}>
        {state.busy ? <LoaderCircle size={14} className="animate-spin" /> : <Sparkles size={14} />}
        {state.busy ? t('Thinking…') : t('Suggest steps')}
      </Button>
      {state.error && <span className="text-xs text-rose-600 dark:text-rose-400">{state.error}</span>}
    </div>
  )
}
