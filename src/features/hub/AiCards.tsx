import { useLiveQuery } from 'dexie-react-hooks'
import { Brain, Camera, NotebookPen, Sparkles, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton, cx } from '../../components/ui'
import { db, getOwn } from '../../db'
import { AI_CONFIGURED } from '../../lib/ai'
import { haptic } from '../../lib/haptics'
import { useSetting, type Go } from '../../lib/hooks'
import { MorningBriefCard } from '../ai/MorningBrief'
import { ServerGated } from '../profile/ServerNote'
import { openSheet } from './sheetStore'
import { reviewId, reviewWeek } from './streak'

/* The hub's ways into the AI features. All of them hide when AI isn't set up. */

/** The morning brief, near the top until midday. */
export function MorningBriefSlot({ go, now }: { go: Go; now: Date; className?: string }) {
  const h = now.getHours()
  if (!AI_CONFIGURED || h < 4 || h >= 12) return null
  return <MorningBriefCard go={go} />
}

/** Brain dump and Snap, next to quick add (not for an account the Hub server isn't open to yet). */
export function AiQuickButtons() {
  if (!AI_CONFIGURED) return null
  return (
    <ServerGated>
      <div className="flex items-center gap-1.5">
        <QuickPill label="Brain dump" onClick={() => openSheet({ kind: 'brain-dump' })}>
          <Brain size={15} />
        </QuickPill>
        <QuickPill label="Snap" onClick={() => openSheet({ kind: 'snap' })}>
          <Camera size={15} />
        </QuickPill>
      </div>
    </ServerGated>
  )
}

function QuickPill({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => {
        haptic()
        onClick()
      }}
      title={label}
      aria-label={label}
      className="inline-flex h-8 items-center gap-1.5 rounded-full bg-slate-100 px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200 active:scale-95 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
    </button>
  )
}

/** "Ask Hub" in the hub's header. */
export function AskButton() {
  if (!AI_CONFIGURED) return null
  return (
    <ServerGated>
      <AskButtonInner />
    </ServerGated>
  )
}

function AskButtonInner() {
  return (
    <button
      type="button"
      onClick={() => {
        haptic()
        openSheet({ kind: 'ask' })
      }}
      aria-label="Ask Hub"
      title="Ask Hub (A)"
      className="inline-flex items-center gap-1 rounded-lg p-2 text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 active:scale-90 md:px-2.5 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
    >
      <Sparkles size={18} />
      <span className="hidden text-sm font-medium md:inline">Ask</span>
    </button>
  )
}

interface ReviewPromptState {
  /** The week (Monday) the prompt was put away for */
  dismissed: string
}

/** On Sunday (and Monday morning), a nudge to review the week, until it's done or put away. */
export function ReviewPrompt({ now, className }: { go: Go; now: Date; className?: string }) {
  const week = reviewWeek(now)
  const [state, setState] = useSetting<ReviewPromptState>('hub-review-prompt', { dismissed: '' })
  const done = useLiveQuery(() => (week ? getOwn(db.reviews, reviewId(week)).then((r) => !!r) : true), [week])
  if (!AI_CONFIGURED || !week || done !== false || state.dismissed === week) return null
  return (
    <ServerGated>
      <section className={cx('card animate-enter relative flex items-center gap-3 p-3.5 md:p-4', className)} aria-label="Weekly review">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500 text-white">
          <NotebookPen size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Review your week</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">A few minutes to look back and set up next week.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            haptic()
            openSheet({ kind: 'weekly-review' })
          }}
          className="shrink-0 rounded-full bg-violet-600 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-violet-700 active:scale-95"
        >
          Start
        </button>
        <IconButton label="Not this week" className="-mr-1 h-8 w-8 shrink-0" onClick={() => void setState({ dismissed: week })}>
          <X size={16} />
        </IconButton>
      </section>
    </ServerGated>
  )
}
