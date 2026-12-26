import { AlertCircle, CalendarDays, Lightbulb, ListChecks, Loader2, Mail, Mic, RotateCcw, Sparkles, Square as StopIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useLists } from '../../components/tasks'
import { Button, cx } from '../../components/ui'
import { haptic } from '../../lib/haptics'
import { msg, t, tn } from '../../i18n'
import type { useDictation } from '../../lib/mail'
import { PRIORITY_LABELS, type Priority } from '../../types'
import { AiKeyForm } from './AiKey'
import { draftsReady, type Draft, type EmailDraft, type EventDraft, type IdeaDraft, type TaskDraft } from './items'
import { aiStateText, type AiState } from './status'

/** "Thinking…" with a spinner. */
export function Thinking({ text }: { text?: string }) {
  return (
    <p className="flex items-center gap-2 py-3 text-sm text-slate-500 dark:text-slate-400" role="status">
      <Loader2 size={16} className="animate-spin text-violet-500" /> {text ?? t('Thinking…')}
    </p>
  )
}

/** Why Claude can't be asked right now (null when it can, or while checking). Without a key of their own, a place to add one. */
export function AiNotReady({ state }: { state: AiState }) {
  if (state === 'ready' || state === 'checking') return null
  if (state === 'need-key') {
    return (
      <div className="space-y-3 rounded-xl bg-violet-50 px-3 py-3 dark:bg-violet-500/10">
        <p className="flex items-start gap-2 text-sm text-violet-950 dark:text-violet-100">
          <Sparkles size={16} className="mt-0.5 shrink-0 text-violet-500" /> {aiStateText(state)}
        </p>
        <AiKeyForm />
      </div>
    )
  }
  return (
    <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
      <Sparkles size={16} className="mt-0.5 shrink-0" /> {aiStateText(state)}
    </p>
  )
}

export function ErrorNote({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-800 dark:bg-rose-500/10 dark:text-rose-200" role="alert">
      <AlertCircle size={16} className="mt-0.5 shrink-0" />
      <span className="min-w-0 flex-1">{text}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="inline-flex shrink-0 items-center gap-1 font-medium underline-offset-2 hover:underline">
          <RotateCcw size={13} /> {t('Try again')}
        </button>
      )}
    </div>
  )
}

/**
 * A text box you can type into or talk to (the browser's dictation). `value` is what's
 * typed; words still being heard show underneath while talking. The caller owns the
 * dictation, so it can take those words too.
 */
export function TalkBox({
  value,
  onChange,
  placeholder,
  rows = 7,
  disabled,
  dictation,
}: {
  value: string
  onChange: (v: string) => void
  placeholder: string
  rows?: number
  disabled?: boolean
  dictation: ReturnType<typeof useDictation>
}) {
  return (
    <div>
      <div className="relative">
        <textarea
          className="field w-full resize-y pb-12 leading-relaxed"
          rows={rows}
          value={value}
          readOnly={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
        {dictation.listening && dictation.interim && (
          <p className="pointer-events-none absolute start-3 end-3 bottom-12 truncate text-sm text-slate-400 italic">{dictation.interim}</p>
        )}
        {dictation.supported && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              haptic()
              if (dictation.listening) dictation.stop()
              else dictation.start()
            }}
            aria-label={dictation.listening ? t('Stop listening') : t('Talk')}
            className={cx(
              'absolute end-2 bottom-2 inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition disabled:opacity-50',
              dictation.listening ? 'animate-pulse bg-rose-500 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200',
            )}
          >
            {dictation.listening ? <StopIcon size={14} fill="currentColor" /> : <Mic size={16} />}
            {dictation.listening ? t('Done') : t('Talk')}
          </button>
        )}
      </div>
      {dictation.error && <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">{dictation.error}</p>}
    </div>
  )
}

/* ---------- Editable cards for what Claude found ---------- */

const GROUPS: { kind: Draft['kind']; title: string; icon: ReactNode }[] = [
  { kind: 'task', title: msg('Tasks'), icon: <ListChecks size={15} className="text-accent-600 dark:text-accent-400" /> },
  { kind: 'event', title: msg('Events'), icon: <CalendarDays size={15} className="text-sky-600 dark:text-sky-400" /> },
  { kind: 'idea', title: msg('Ideas'), icon: <Lightbulb size={15} className="text-amber-500" /> },
  { kind: 'email', title: msg('Email drafts'), icon: <Mail size={15} className="text-cyan-600" /> },
]

const small = 'field py-1.5 text-sm'

function draftLabel(d: Draft): string {
  const name = (d.kind === 'idea' ? d.text : d.kind === 'email' ? d.subject || d.notes : d.title).trim().slice(0, 80)
  return name ? t('Add this: {name}', { name }) : t('Add this')
}

/** Every draft as a card with a tick box; changes go straight back through onChange. */
export function DraftList({ drafts, onChange }: { drafts: Draft[]; onChange: (next: Draft[]) => void }) {
  const lists = useLists()
  const update = (key: string, patch: Partial<Draft>) => onChange(drafts.map((d) => (d.key === key ? ({ ...d, ...patch } as Draft) : d)))
  return (
    <div className="space-y-4">
      <datalist id="ai-lists">
        {lists.filter((l) => !l.archived).map((l) => (
          <option key={l.id} value={l.name} />
        ))}
      </datalist>
      {GROUPS.map((g) => {
        const items = drafts.filter((d) => d.kind === g.kind)
        if (!items.length) return null
        return (
          <section key={g.kind}>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              {g.icon} {t('{group} ({n})', { group: t(g.title), n: items.length })}
            </h3>
            <ul className="space-y-2">
              {items.map((d) => (
                <li
                  key={d.key}
                  className={cx('flex gap-3 rounded-xl border p-3 transition', d.on ? 'border-slate-200 dark:border-slate-700' : 'border-dashed border-slate-200 opacity-60 dark:border-slate-800')}
                >
                  <input
                    type="checkbox"
                    checked={d.on}
                    onChange={(e) => {
                      haptic()
                      update(d.key, { on: e.target.checked })
                    }}
                    // Names the draft; ticked means it will be added.
                    aria-label={draftLabel(d)}
                    className="mt-2 h-4 w-4 shrink-0 accent-accent-600"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    {d.kind === 'task' && <TaskFields d={d} set={(p) => update(d.key, p)} />}
                    {d.kind === 'event' && <EventFields d={d} set={(p) => update(d.key, p)} />}
                    {d.kind === 'idea' && <IdeaFields d={d} set={(p) => update(d.key, p)} />}
                    {d.kind === 'email' && <EmailFields d={d} set={(p) => update(d.key, p)} />}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function TaskFields({ d, set }: { d: TaskDraft; set: (p: Partial<TaskDraft>) => void }) {
  return (
    <>
      <input className={cx(small, 'font-medium')} value={d.title} onChange={(e) => set({ title: e.target.value })} aria-label={t('Task')} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <input type="date" className={small} value={d.due} onChange={(e) => set({ due: e.target.value })} aria-label={t('Due date')} />
        <input type="time" className={small} value={d.dueTime} disabled={!d.due} onChange={(e) => set({ dueTime: e.target.value })} aria-label={t('Due time')} />
        <select className={small} value={d.priority} onChange={(e) => set({ priority: Number(e.target.value) as Priority })} aria-label={t('Priority')}>
          {([0, 1, 2, 3] as Priority[]).map((p) => (
            <option key={p} value={p}>
              {p ? t('{priority} priority', { priority: t(PRIORITY_LABELS[p]) }) : t('No priority')}
            </option>
          ))}
        </select>
        <input className={small} list="ai-lists" value={d.list} onChange={(e) => set({ list: e.target.value })} placeholder={t('List')} aria-label={t('List')} />
      </div>
      {d.notes && <p className="text-xs text-slate-500 dark:text-slate-400">{d.notes}</p>}
    </>
  )
}

function EventFields({ d, set }: { d: EventDraft; set: (p: Partial<EventDraft>) => void }) {
  return (
    <>
      <input className={cx(small, 'font-medium')} value={d.title} onChange={(e) => set({ title: e.target.value })} aria-label={t('Event')} />
      <div className="grid grid-cols-3 gap-2">
        <input type="date" className={small} value={d.date} onChange={(e) => e.target.value && set({ date: e.target.value })} aria-label={t('Date')} />
        <input type="time" className={small} value={d.start} onChange={(e) => set({ start: e.target.value })} aria-label={t('Starts')} />
        <input type="time" className={small} value={d.end} disabled={!d.start} onChange={(e) => set({ end: e.target.value })} aria-label={t('Ends')} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input className={cx(small, 'min-w-0 flex-1')} value={d.location} onChange={(e) => set({ location: e.target.value })} placeholder={t('Where (optional)')} aria-label={t('Where')} />
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
          <input type="checkbox" checked={d.weekly} onChange={(e) => set({ weekly: e.target.checked })} className="accent-accent-600" /> {t('Every week')}
        </label>
      </div>
      {d.notes && <p className="text-xs text-slate-500 dark:text-slate-400">{d.notes}</p>}
    </>
  )
}

function IdeaFields({ d, set }: { d: IdeaDraft; set: (p: Partial<IdeaDraft>) => void }) {
  return <textarea className={cx(small, 'resize-y')} rows={2} value={d.text} onChange={(e) => set({ text: e.target.value })} aria-label={t('Idea')} />
}

function EmailFields({ d, set }: { d: EmailDraft; set: (p: Partial<EmailDraft>) => void }) {
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className={small} inputMode="email" value={d.to} onChange={(e) => set({ to: e.target.value })} placeholder={t('To (optional)')} aria-label={t('To')} />
        <input className={small} value={d.subject} onChange={(e) => set({ subject: e.target.value })} placeholder={t('Subject (optional)')} aria-label={t('Subject')} />
      </div>
      <textarea className={cx(small, 'resize-y')} rows={3} value={d.notes} onChange={(e) => set({ notes: e.target.value })} aria-label={t('What the email should say')} />
      <p className="text-xs text-slate-400">{t('Saved to Email drafts, where Write it properly turns it into a finished email.')}</p>
    </>
  )
}

/** The "Add selected" button. */
export function AddSelected({ drafts, busy, onAdd }: { drafts: Draft[]; busy: boolean; onAdd: () => void }) {
  const n = drafts.filter((d) => d.on).length
  return (
    <Button variant="primary" disabled={busy || !draftsReady(drafts)} onClick={onAdd}>
      {busy ? <Loader2 size={16} className="animate-spin" /> : null}
      {n ? tn(n, 'Add {n} item', 'Add {n} items') : t('Add selected')}
    </Button>
  )
}
