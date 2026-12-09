import { cx } from '../../components/ui'
import { t } from '../../i18n'
import { formatMoney } from './format'
import { convert } from './fx'
import { useSecondCurrency } from './hooks'

/** "≈ SAR 1,234": `amount` (in `currency`) in the second currency; nothing without one or a rate. */
export function Approx({ amount, currency, className, whole }: { amount: number; currency: string; className?: string; whole?: boolean }) {
  const second = useSecondCurrency(currency)
  if (!second) return null
  const v = convert(amount, currency, second.code, second.rates)
  if (v === null) return null
  return (
    <span className={cx('text-xs font-normal text-slate-400 tabular-nums dark:text-slate-500', className)} title={second.rates ? t('At the {date} rate', { date: second.rates.date }) : t('At the latest rate')}>
      ≈ {formatMoney(v, second.code, { whole: whole ?? Math.abs(v) >= 1000 })}
    </span>
  )
}
