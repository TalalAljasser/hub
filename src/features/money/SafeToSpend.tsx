import { ShieldCheck } from 'lucide-react'
import { cx } from '../../components/ui'
import { t } from '../../i18n'
import { useNow } from '../../lib/hooks'
import { haptic } from '../../lib/haptics'
import { formatMoney } from './format'
import { useSafeToSpend } from './hooks'
import { forecastLine } from './safe'
import { TONE_TEXT } from './tones'

/**
 * A compact "safe to spend today" for the hub (or anywhere): today's amount and the
 * month left, or, with no budget set, where the month is heading. Tapping it runs
 * `onOpen` (e.g. open Money). Renders nothing until it has loaded.
 */
export function SafeToSpend({ now: given, onOpen, className }: { now?: Date; onOpen?: () => void; className?: string }) {
  const ticking = useNow(60_000)
  const now = given ?? ticking
  const data = useSafeToSpend(now)
  if (!data) return null
  const { safe: s, prefs } = data
  const cur = prefs.currency
  const over = s.budget > 0 && s.today < 0
  const f = forecastLine(s, cur, now, true)

  const body = (
    <>
      <span className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        <ShieldCheck size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
        {s.budget > 0 ? t('Safe to spend today') : t('This month')}
      </span>
      {s.budget > 0 ? (
        <>
          <span className={cx('block text-xl leading-tight font-bold tabular-nums', over && 'text-rose-600 dark:text-rose-400')}>
            {formatMoney(Math.max(0, s.today), cur, { whole: s.today >= 100 })}
          </span>
          <span className={cx('block truncate text-xs', s.left < 0 ? TONE_TEXT.over : 'text-slate-500 dark:text-slate-400')}>
            {over
              ? t('{amount} over today’s share', { amount: formatMoney(-s.today, cur) })
              : s.left < 0
                ? t('{amount} over this month', { amount: formatMoney(-s.left, cur, { whole: true }) })
                : t('{amount} left this month', { amount: formatMoney(s.left, cur, { whole: true }) })}
          </span>
        </>
      ) : (
        <>
          <span className="block text-xl leading-tight font-bold tabular-nums">{formatMoney(s.spent, cur, { whole: true })}</span>
          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{f.text}</span>
        </>
      )}
    </>
  )

  if (!onOpen) return <div className={cx('min-w-0', className)}>{body}</div>
  return (
    <button
      type="button"
      onClick={() => {
        haptic()
        onOpen()
      }}
      className={cx('block min-w-0 text-start', className)}
    >
      {body}
    </button>
  )
}
