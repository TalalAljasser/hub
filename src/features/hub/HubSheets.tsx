import { Command } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { QuickAddEvent } from '../../components/events'
import { QuickAddTask } from '../../components/tasks'
import { Sheet } from '../../components/ui'
import { AI_CONFIGURED } from '../../lib/ai'
import { todayKey } from '../../lib/dates'
import type { Go } from '../../lib/hooks'
import { AskSheet } from '../ai/Ask'
import { BrainDumpSheet } from '../ai/BrainDump'
import { PlanDaySheet } from '../ai/PlanDay'
import { SnapSheet } from '../ai/Snap'
import { WeeklyReviewSheet } from '../ai/WeeklyReview'
import { CountdownsSheet } from './CountdownsSheet'
import { RoutinesSheet } from './RoutinesSheet'
import { GO_LIST, SHORTCUT_LIST } from './shortcuts'
import { closeSheet, useHubSheet } from './sheetStore'

/** Every sheet openSheet() can show. Mounted once in App, above any open section. */
export function HubSheets({ go }: { go: Go }) {
  const s = useHubSheet()
  const kind = s?.kind
  // Kept after the sheet closes, so it doesn't change while it slides away.
  const [snapMode, setSnapMode] = useState<'events' | 'receipt'>('events')
  const wantSnap = s?.kind === 'snap' ? (s.mode ?? 'events') : snapMode
  if (wantSnap !== snapMode) setSnapMode(wantSnap)
  return (
    <>
      <QuickSheet open={kind === 'new-task' || kind === 'new-event'} mode={kind === 'new-event' ? 'event' : 'task'} onClose={closeSheet} />
      <ShortcutsSheet open={kind === 'shortcuts'} onClose={closeSheet} />
      <CountdownsSheet open={kind === 'countdowns'} onClose={closeSheet} editId={s?.kind === 'countdowns' ? s.editId : undefined} adding={s?.kind === 'countdowns' ? s.adding : undefined} />
      <RoutinesSheet open={kind === 'routines'} onClose={closeSheet} runId={s?.kind === 'routines' ? s.runId : undefined} />
      {AI_CONFIGURED && (
        <>
          <AskSheet open={kind === 'ask'} onClose={closeSheet} go={go} initial={s?.kind === 'ask' ? s.initial : undefined} />
          <BrainDumpSheet open={kind === 'brain-dump'} onClose={closeSheet} />
          <SnapSheet open={kind === 'snap'} onClose={closeSheet} mode={wantSnap} />
          <PlanDaySheet open={kind === 'plan-day'} onClose={closeSheet} />
          <WeeklyReviewSheet open={kind === 'weekly-review'} onClose={closeSheet} />
        </>
      )}
    </>
  )
}

/** "n" / "e" from anywhere: add a task or an event without leaving what you're doing. */
function QuickSheet({ open, mode, onClose }: { open: boolean; mode: 'task' | 'event'; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={mode === 'task' ? 'New task' : 'New event'}>
      <FocusFirstInput open={open} mode={mode}>
        {mode === 'task' ? <QuickAddTask placeholder="call the dentist fri 5pm #personal !high" /> : <QuickAddEvent date={todayKey()} />}
      </FocusFirstInput>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Enter to add. Add as many as you like; Esc to close.</p>
    </Sheet>
  )
}

/** Puts the cursor in the sheet's box when it opens (QuickAddEvent has no autoFocus of its own). */
function FocusFirstInput({ open, mode, children }: { open: boolean; mode: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const id = requestAnimationFrame(() => ref.current?.querySelector('input')?.focus())
    return () => cancelAnimationFrame(id)
  }, [open, mode])
  return <div ref={ref}>{children}</div>
}

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="flex shrink-0 gap-1">
      {keys.map((k) => (
        <kbd key={k} className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-slate-200 bg-slate-50 px-1.5 font-sans text-xs font-semibold text-slate-600 shadow-[0_1px_0] shadow-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:shadow-slate-700">
          {k}
        </kbd>
      ))}
    </span>
  )
}

/** Every keyboard shortcut and ⌘K command, on "?" or from Settings. */
function ShortcutsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const commands = [
    ['new task call the dentist fri 5pm', 'Adds a task'],
    ['new event lunch tomorrow 1pm', 'Adds an event'],
    ['new idea podcast about maps', 'Saves an idea'],
    ['log coffee 3.50', 'Adds spending to Money'],
    ['start focus 25', 'Starts the focus timer'],
    ['go to money', 'Opens a section'],
    ...(AI_CONFIGURED ? [['ask what’s due this week?', 'Asks Hub'], ['plan my day', 'Fits tasks around your day']] : []),
  ]
  return (
    <Sheet open={open} onClose={onClose} title="Keyboard shortcuts">
      <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">Single keys work whenever you’re not typing in a box.</p>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {SHORTCUT_LIST.filter((s) => !s.ai || AI_CONFIGURED).map((s) => (
          <li key={s.label} className="flex items-center justify-between gap-3 py-2 text-sm">
            {s.label}
            <Keys keys={s.keys} />
          </li>
        ))}
      </ul>
      <h3 className="mt-5 mb-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">Go to (press G, then)</h3>
      <ul className="grid grid-cols-2 gap-x-4">
        {GO_LIST.map((g) => (
          <li key={g.key} className="flex items-center justify-between gap-2 py-1.5 text-sm">
            {g.label}
            <Keys keys={[g.key]} />
          </li>
        ))}
      </ul>
      <h3 className="mt-5 mb-1 flex items-center gap-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">
        <Command size={12} /> K commands
      </h3>
      <ul className="space-y-1.5">
        {commands.map(([cmd, what]) => (
          <li key={cmd} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[13px] dark:bg-slate-800">{cmd}</code>
            <span className="text-slate-500 dark:text-slate-400">{what}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
