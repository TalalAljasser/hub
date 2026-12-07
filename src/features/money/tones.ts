import type { BudgetTone } from './calc'

/** Text colour for a budget state (always shown with words, never colour alone). */
export const TONE_TEXT: Record<BudgetTone, string> = {
  good: 'text-emerald-700 dark:text-emerald-400',
  warn: 'text-amber-700 dark:text-amber-400',
  over: 'text-rose-600 dark:text-rose-400',
}
