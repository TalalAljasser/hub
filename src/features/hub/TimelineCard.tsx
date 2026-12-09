import { addDays } from 'date-fns'
import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { Segmented, cx } from '../../components/ui'
import { t } from '../../i18n'
import { AI_CONFIGURED } from '../../lib/ai'
import { toKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { Go } from '../../lib/hooks'
import { DayTimeline } from './DayTimeline'
import { openSheet } from './sheetStore'

/** The day timeline on the hub: today (or tomorrow), with "Plan my day" when AI is set up. */
export function TimelineCard({ go, now, className }: { go: Go; now: Date; className?: string }) {
  const [which, setWhich] = useState<'today' | 'tomorrow'>('today')
  const day = toKey(which === 'today' ? now : addDays(now, 1))
  return (
    <section className={cx('card p-4', className)} aria-label={t('Your day')}>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Segmented
          value={which}
          onChange={setWhich}
          options={[
            { value: 'today', label: t('Today') },
            { value: 'tomorrow', label: t('Tomorrow') },
          ]}
        />
        {AI_CONFIGURED && (
          <button
            type="button"
            onClick={() => {
              haptic()
              openSheet({ kind: 'plan-day' })
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent-50 px-3 py-1.5 text-xs font-semibold text-accent-700 transition hover:bg-accent-100 active:scale-95 dark:bg-accent-500/15 dark:text-accent-300 dark:hover:bg-accent-500/25"
          >
            <Sparkles size={13} /> {t('Plan my day')}
          </button>
        )}
      </header>
      <DayTimeline key={day} day={day} now={now} go={go} collapsePast={which === 'today'} />
    </section>
  )
}
