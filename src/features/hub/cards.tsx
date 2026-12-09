import type { ComponentType } from 'react'
import { cx } from '../../components/ui'
import { TileBoundary } from '../../hubTiles'
import type { Go } from '../../lib/hooks'
import { useGoals } from '../goals/data'
import { GoalsGlimpse } from '../goals/GoalsGlimpse'
import { useMoneyPrefs } from '../money/hooks'
import { SafeToSpend } from '../money/SafeToSpend'
import { RainNotice } from '../world/RainNotice'
import { TransitCard } from '../world/TransitCard'
import { MorningBriefSlot, ReviewPrompt } from './AiCards'
import { PinnedCountdowns } from './CountdownsSheet'
import { NowCard } from './NowCard'
import { TimelineCard } from './TimelineCard'

export interface HubCardProps {
  go: Go
  now: Date
}

/**
 * A card on the hub, above the grid ('top') or below it ('bottom'). On a laptop the
 * cards sit two across: 'half' cards pair up, 'full' ones take the row. A card that
 * has nothing to show renders null and takes no space.
 */
export interface HubCard {
  id: string
  slot: 'top' | 'bottom'
  span?: 'full' | 'half'
  Component: ComponentType<HubCardProps>
}

/** Your open goals (none: no card; Tasks → Goals is where to set one). */
function GoalsCard({ go }: HubCardProps) {
  const goals = useGoals()
  if (!goals.some((g) => !g.done)) return null
  return <GoalsGlimpse go={go} />
}

/** Safe to spend today, once there's a monthly budget to measure it against. */
function SafeToSpendCard({ go, now }: HubCardProps) {
  const [prefs, , loaded] = useMoneyPrefs()
  if (!loaded || !((prefs.budgets[''] ?? 0) > 0)) return null
  return <SafeToSpend now={now} onOpen={() => go('money')} className="card w-full p-3.5 md:p-4" />
}

/** TfL lines and stops (London only: it hides itself elsewhere). */
function TransitHubCard({ go }: HubCardProps) {
  return <TransitCard onOpen={() => go('life', { tab: 'transit' })} />
}

/**
 * The hub's cards, in order. Kept calm on a phone: most hide themselves when there's
 * nothing worth saying (no rain, no goals, no budget, not in London…).
 */
export const HUB_CARDS: HubCard[] = [
  { id: 'countdowns', slot: 'top', Component: PinnedCountdowns },
  { id: 'now', slot: 'top', Component: NowCard },
  { id: 'morning-brief', slot: 'top', Component: MorningBriefSlot },
  { id: 'rain', slot: 'top', Component: RainNotice },
  { id: 'timeline', slot: 'bottom', Component: TimelineCard },
  { id: 'goals', slot: 'bottom', span: 'half', Component: GoalsCard },
  { id: 'safe-to-spend', slot: 'bottom', span: 'half', Component: SafeToSpendCard },
  { id: 'transit', slot: 'bottom', Component: TransitHubCard },
  { id: 'weekly-review', slot: 'bottom', Component: ReviewPrompt },
]

export function HubCards({ slot, go, now, className }: HubCardProps & { slot: HubCard['slot']; className?: string }) {
  const cards = HUB_CARDS.filter((c) => c.slot === slot)
  if (cards.length === 0) return null
  return (
    // Empty wrappers (a card with nothing to show) are hidden, so they leave no gap.
    <div className={cx('grid gap-3 md:grid-cols-2 md:gap-4 [&>:empty]:hidden', className)}>
      {cards.map(({ id, span = 'full', Component }) => (
        <div key={id} className={cx('min-w-0', span === 'full' && 'md:col-span-2')} data-card={id}>
          <TileBoundary>
            <Component go={go} now={now} />
          </TileBoundary>
        </div>
      ))}
    </div>
  )
}
