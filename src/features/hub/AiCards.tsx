import { useLiveQuery } from 'dexie-react-hooks'
import { Brain, Camera, NotebookPen, Sparkles, X, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { IconButton, Sheet, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { db, getOwn } from '../../db'
import { msg, t } from '../../i18n'
import { AI_CONFIGURED } from '../../lib/ai'
import { haptic } from '../../lib/haptics'
import { useSetting, type Go } from '../../lib/hooks'
import { MorningBriefCard, useBriefPushSync } from '../ai/MorningBrief'
import { ServerGated } from '../profile/ServerNote'
import { openSheet, type HubSheet } from './sheetStore'
import { reviewId, reviewWeek } from './streak'

/* The hub's ways into the AI features. All of them hide when AI isn't set up. */

/** The morning brief, near the top until midday. */
export function MorningBriefSlot({ go, now }: { go: Go; now: Date; className?: string }) {
  useBriefPushSync()
  const h = now.getHours()
  if (!AI_CONFIGURED || h < 4 || h >= 12) return null
  return <MorningBriefCard go={go} />
}

const PILL =
  'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-200 active:scale-95 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'

/**
 * Next to quick add (not for an account the Hub server isn't open to yet). On bigger
 * screens: Brain dump and Snap, each labelled, with Ask in the header. On a phone there
 * isn't room to label all three, so one AI button opens a menu of Ask, Brain dump and Snap.
 */
export function AiQuickButtons() {
  if (!AI_CONFIGURED) return null
  return (
    <ServerGated>
      <AiMenuButton />
      <div className="hidden items-center gap-1.5 sm:flex">
        <QuickPill label={t('Brain dump')} onClick={() => openSheet({ kind: 'brain-dump' })}>
          <Brain size={16} />
        </QuickPill>
        <QuickPill label={t('Snap')} onClick={() => openSheet({ kind: 'snap' })}>
          <Camera size={16} />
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
      className={PILL}
    >
      {children}
      {label}
    </button>
  )
}

/** Titles and text are English (msg): shown with t(), once the language has loaded. */
const AI_CHOICES: { sheet: HubSheet; title: string; text: string; icon: LucideIcon }[] = [
  { sheet: { kind: 'ask' }, title: msg('Ask {app}'), text: msg('Ask about your tasks, calendar, money and more.'), icon: Sparkles },
  { sheet: { kind: 'brain-dump' }, title: msg('Brain dump'), text: msg('Get everything off your mind, and Claude sorts it into tasks, events and ideas.'), icon: Brain },
  { sheet: { kind: 'snap' }, title: msg('Snap'), text: msg('Take a photo of a poster, letter or timetable, and Claude finds the dates.'), icon: Camera },
]

/** Phones only: one labelled AI button that opens a menu of Ask, Brain dump and Snap. */
function AiMenuButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          haptic()
          setOpen(true)
        }}
        className={cx(PILL, 'sm:hidden')}
      >
        <Sparkles size={16} /> {t('AI')}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={t('AI')}>
        <ul className="space-y-1">
          {AI_CHOICES.map(({ sheet, title, text, icon: Icon }) => (
            <li key={title}>
              <button
                type="button"
                onClick={() => {
                  haptic()
                  setOpen(false)
                  openSheet(sheet)
                }}
                className="flex min-h-14 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition hover:bg-slate-100 active:scale-[0.99] dark:hover:bg-slate-800"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500 text-white">
                  <Icon size={19} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{t(title, { app: APP_NAME })}</span>
                  <span className="block text-sm text-slate-500 dark:text-slate-400">{t(text)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  )
}

/** "Ask" in the hub's header (bigger screens; on a phone it's in the AI menu by quick add). */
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
      aria-label={t('Ask {app}', { app: APP_NAME })}
      title={t('Ask {app} (A)', { app: APP_NAME })}
      className="hidden h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2.5 text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 active:scale-90 sm:inline-flex dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
    >
      <Sparkles size={18} />
      <span className="text-sm font-medium">{t('Ask')}</span>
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
      <section className={cx('card animate-enter relative flex items-center gap-3 p-3.5 md:p-4', className)} aria-label={t('Weekly review')}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500 text-white">
          <NotebookPen size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{t('Review your week')}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('A few minutes to look back and set up next week.')}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            haptic()
            openSheet({ kind: 'weekly-review' })
          }}
          className="shrink-0 rounded-full bg-violet-600 px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-violet-700 active:scale-95"
        >
          {t('Start')}
        </button>
        <IconButton label={t('Not this week')} className="-me-1 h-8 w-8 shrink-0" onClick={() => void setState({ dismissed: week })}>
          <X size={16} />
        </IconButton>
      </section>
    </ServerGated>
  )
}
