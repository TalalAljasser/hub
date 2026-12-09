import type { ComponentType } from 'react'
import { cx } from '../../components/ui'
import { TileBoundary } from '../../hubTiles'
import type { Go } from '../../lib/hooks'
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

/** The hub's cards, in order. Add new ones here (e.g. a TfL card, a rain notice, safe-to-spend). */
export const HUB_CARDS: HubCard[] = [
  { id: 'countdowns', slot: 'top', Component: PinnedCountdowns },
  { id: 'now', slot: 'top', Component: NowCard },
  { id: 'morning-brief', slot: 'top', Component: MorningBriefSlot },
  { id: 'weekly-review', slot: 'top', Component: ReviewPrompt },
  { id: 'timeline', slot: 'bottom', Component: TimelineCard },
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
