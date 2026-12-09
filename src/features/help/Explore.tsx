import { BookOpen, Cake, CalendarPlus, CalendarSync, Check, Compass, ListChecks, PiggyBank, Repeat2, Sparkles, X, type LucideIcon } from 'lucide-react'
import { useEffect } from 'react'
import { toast } from '../../components/Toast'
import { IconButton, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { msg, t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { Go } from '../../lib/hooks'
import { setPref } from '../../lib/prefs'
import { openSheet, useHubSheet } from '../hub/sheetStore'
import { ASK_TRIED, HINTS_PREF, exploreProgress, type ExploreId, type HintPrefs } from './hints'
import { closeHint, reopenHint, useHubHelp } from './useHelp'

/** Each item: its words (msg() text), its icon, and where it takes you. */
const ITEMS: Record<ExploreId, { label: string; icon: LucideIcon; open: (go: Go) => void }> = {
  task: { label: msg('Add a task'), icon: ListChecks, open: () => openSheet({ kind: 'new-task' }) },
  event: { label: msg('Add an event'), icon: CalendarPlus, open: () => openSheet({ kind: 'new-event' }) },
  budget: { label: msg('Set a budget'), icon: PiggyBank, open: (go) => go('money', { tab: 'budget' }) },
  ask: { label: msg('Try Ask'), icon: Sparkles, open: () => openSheet({ kind: 'ask' }) },
  habit: { label: msg('Add a habit'), icon: Repeat2, open: (go) => go('health', { tab: 'habits' }) },
  calendar: { label: msg('Link a calendar'), icon: CalendarSync, open: (go) => go('settings', { focus: 'connections' }) },
  journal: { label: msg('Log your mood'), icon: BookOpen, open: (go) => go('life', { tab: 'journal' }) },
  person: { label: msg('Add a birthday'), icon: Cake, open: (go) => go('life', { tab: 'people' }) },
}

/**
 * The hub's "Explore Hub" card for someone new: six things to try, each opening the place
 * to do it and ticking itself once it's done. It goes for good once they're all done or
 * it's closed (it counts as one of the hub's tips; see hints.ts).
 */
export function ExploreCard({ go }: { go: Go }) {
  const help = useHubHelp()
  const sheet = useHubSheet()
  const triedAsk = !!help?.prefs[ASK_TRIED]
  const items = help?.items
  const allDone = !!items && items.every((i) => i.done)
  const closed = !!help?.prefs.explore

  // Opening Ask from anywhere (the header, ⌘K, a shortcut) ticks "Try Ask".
  useEffect(() => {
    if (help && sheet?.kind === 'ask' && !triedAsk) void setPref<HintPrefs>(HINTS_PREF, { [ASK_TRIED]: true })
  }, [help, sheet, triedAsk])
  // Once everything's done, the card stays gone even if things are deleted later.
  useEffect(() => {
    if (allDone && !closed) void closeHint('explore')
  }, [allDone, closed])

  if (!help || !items || !help.shown.includes('explore')) return null
  const { done, total } = exploreProgress(items)

  const close = () => {
    haptic()
    void closeHint('explore')
    toast(t('Explore {app} is hidden.', { app: APP_NAME }), { undo: () => reopenHint('explore') })
  }

  return (
    <section className="card animate-enter p-3.5 md:p-4" aria-label={t('Explore {app}', { app: APP_NAME })}>
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-600 text-white">
          <Compass size={16} strokeWidth={2.25} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-tight font-semibold tracking-tight">{t('Explore {app}', { app: APP_NAME })}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('{done} of {total} done', { done, total })}</p>
        </div>
        <IconButton label={t('Hide Explore {app}', { app: APP_NAME })} className="-me-2 h-8 w-8 shrink-0" onClick={close}>
          <X size={16} />
        </IconButton>
      </div>
      <div
        className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
        role="progressbar"
        aria-label={t('Explore {app} progress', { app: APP_NAME })}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <div className="h-full rounded-full bg-accent-500 transition-[width] duration-500" style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <ul className="mt-2.5 grid grid-cols-2 gap-1.5 md:grid-cols-3">
        {items.map(({ id, done: ticked }) => {
          const item = ITEMS[id]
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => {
                  haptic()
                  if (id === 'ask') void setPref<HintPrefs>(HINTS_PREF, { [ASK_TRIED]: true })
                  item.open(go)
                }}
                className={cx(
                  'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start text-sm transition active:scale-[0.98]',
                  ticked
                    ? 'bg-slate-50 text-slate-400 dark:bg-slate-800/40 dark:text-slate-500'
                    : 'bg-slate-100 font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
                )}
              >
                <span
                  className={cx(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                    ticked ? 'bg-emerald-500 text-white' : 'text-slate-400 dark:text-slate-500',
                  )}
                >
                  {ticked ? <Check size={12} strokeWidth={3} /> : <item.icon size={15} />}
                </span>
                <span className={cx('min-w-0 leading-tight', ticked && 'line-through decoration-slate-300 dark:decoration-slate-600')}>{t(item.label)}</span>
                {ticked && <span className="sr-only">{t('Done')}</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
