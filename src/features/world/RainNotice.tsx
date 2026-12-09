import { Umbrella } from 'lucide-react'
import { cx } from '../../components/ui'
import { formatNumber, t } from '../../i18n'
import { toKey } from '../../lib/dates'
import { useNow } from '../../lib/hooks'
import { useRainForecast } from './forecast'
import { DAY_FROM, DAY_TO, hourWords, rainLine, rainSpell } from './rain'

/**
 * A one-line heads-up when rain is likely for the rest of today ("Rain from 3pm. Take an
 * umbrella."), or tomorrow once it's evening. Shows nothing on dry days, without a place
 * set (Settings → You → Location) or before the first forecast has arrived.
 */
export function RainNotice({ className }: { className?: string }) {
  const now = useNow(5 * 60_000)
  const { forecast } = useRainForecast()
  if (!forecast) return null

  const hour = now.getHours()
  const today = rainSpell(forecast.hours, toKey(now), Math.max(DAY_FROM, hour))
  let text = today ? rainLine(today, hour) : ''
  let chance = today?.chance
  if (!today && hour >= 17) {
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const next = rainSpell(forecast.hours, toKey(tomorrow), DAY_FROM, DAY_TO)
    if (next) {
      text = next.allDay ? t('Tomorrow: rain on and off all day.') : t('Tomorrow: rain from {time}.', { time: hourWords(next.start) })
      chance = next.chance
    }
  }
  if (!text) return null

  return (
    <div
      role="status"
      className={cx(
        'flex items-center gap-2.5 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:bg-sky-500/15 dark:text-sky-100',
        className,
      )}
    >
      <Umbrella size={16} className="shrink-0 text-sky-600 dark:text-sky-300" aria-hidden />
      <span className="min-w-0 flex-1">{text}</span>
      {chance !== undefined && <span className="shrink-0 text-xs text-sky-700/80 tabular-nums dark:text-sky-200/70">{formatNumber(chance / 100, { style: 'percent' })}</span>}
    </div>
  )
}
