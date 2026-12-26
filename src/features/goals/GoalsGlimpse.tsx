import { ChevronRight, Target } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { formatNumber, t } from '../../i18n'
import { asColor } from '../../lib/colors'
import { todayKey } from '../../lib/dates'
import type { Go } from '../../lib/hooks'
import { useGoalData, useGoals } from './data'
import { goalProgress } from './logic'
import { GoalRing } from './Ring'

/**
 * For the hub: your top three goals with their progress. Tapping it opens Tasks → Goals.
 * Shows a nudge to set one when there are none.
 */
export function GoalsGlimpse({ go }: { go: Go }) {
  const goals = useGoals()
  const data = useGoalData()
  const today = todayKey()
  const top = goals.filter((g) => !g.done).slice(0, 3)
  const open = () => go('tasks', { tab: 'goals' })
  const onKey = (e: KeyboardEvent) => {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      open()
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={t('Open goals')}
      onClick={open}
      onKeyDown={onKey}
      className="card cursor-pointer p-3.5 transition outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-accent-500 active:scale-[0.99] md:p-4 dark:hover:border-slate-700"
    >
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500 text-white">
          <Target size={16} strokeWidth={2.25} />
        </span>
        <span className="text-[15px] font-semibold tracking-tight">{t('Goals')}</span>
        <ChevronRight size={16} className="ms-auto text-slate-400 rtl:-scale-x-100" />
      </div>
      {top.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('Set a goal and see how you’re getting on.')}</p>
      ) : (
        <ul className="space-y-2">
          {top.map((g) => {
            const p = data ? goalProgress(g, data, today) : null
            return (
              <li key={g.id} className="flex items-center gap-2.5">
                <GoalRing value={p?.value ?? 0} color={asColor(g.color)} size={34} stroke={4}>
                  <span className="text-xs">{p ? formatNumber(Math.round(p.value * 100)) : ''}</span>
                </GoalRing>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] leading-snug font-medium">{g.title}</p>
                  {p && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{p.label}</p>}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
