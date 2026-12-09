import {
  ArrowDownLeft,
  Car,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Gamepad2,
  GraduationCap,
  HeartPulse,
  Receipt,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  Utensils,
  type LucideIcon,
} from 'lucide-react'
import { IconButton, cx } from '../../components/ui'
import { t } from '../../i18n'
import { monthLabel, shiftMonth, type BudgetTone } from './calc'

const ICONS: Record<string, LucideIcon> = {
  food: Utensils,
  coffee: Coffee,
  groceries: ShoppingBasket,
  transport: Car,
  shopping: ShoppingBag,
  bills: Receipt,
  fun: Gamepad2,
  health: HeartPulse,
  education: GraduationCap,
  income: ArrowDownLeft,
}

/** A small round icon for a category (a tag for ones the user made up). */
export function CategoryIcon({ category, income, size = 'md' }: { category: string; income?: boolean; size?: 'sm' | 'md' }) {
  const Icon = income ? ArrowDownLeft : (ICONS[category.trim().toLowerCase()] ?? Tag)
  return (
    <span
      aria-hidden
      className={cx(
        'flex shrink-0 items-center justify-center rounded-full',
        size === 'sm' ? 'h-6 w-6' : 'h-9 w-9',
        income
          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
      )}
    >
      <Icon size={size === 'sm' ? 13 : 17} className={cx(Icon === ArrowDownLeft && 'rtl:-scale-x-100')} />
    </span>
  )
}

const TONE_BG: Record<BudgetTone | 'plain', string> = {
  good: 'bg-emerald-500',
  warn: 'bg-amber-500',
  over: 'bg-rose-500',
  plain: 'bg-emerald-500',
}

/** A thin progress bar; full width means 100% (anything over stays full). */
export function Bar({
  ratio,
  tone = 'plain',
  label,
  className,
}: {
  ratio: number
  tone?: BudgetTone | 'plain'
  label?: string
  className?: string
}) {
  const pct = Math.max(0, Math.min(100, ratio * 100))
  return (
    <div
      className={cx('h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800', className)}
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuemin={label ? 0 : undefined}
      aria-valuemax={label ? 100 : undefined}
      aria-valuenow={label ? Math.round(ratio * 100) : undefined}
    >
      <div className={cx('h-full rounded-full transition-[width]', TONE_BG[tone])} style={{ width: `${pct}%`, minWidth: pct > 0 ? 4 : 0 }} />
    </div>
  )
}

/** ‹ December 2026 › with a way back to this month. */
export function MonthSwitcher({ month, current, onChange }: { month: string; current: string; onChange: (m: string) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <IconButton label={t('Previous month')} onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft size={20} className="rtl:-scale-x-100" />
      </IconButton>
      <div className="flex min-w-0 flex-col items-center">
        <span className="font-semibold">{monthLabel(month)}</span>
        {month !== current && (
          <button type="button" onClick={() => onChange(current)} className="text-xs font-medium text-accent-600 dark:text-accent-400">
            {t('Back to this month')}
          </button>
        )}
      </div>
      <IconButton label={t('Next month')} onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight size={20} className="rtl:-scale-x-100" />
      </IconButton>
    </div>
  )
}
