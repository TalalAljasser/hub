import { Hourglass, ShieldCheck, Target } from 'lucide-react'
import type { ComponentType } from 'react'
import { cx } from '../../components/ui'
import { t } from '../../i18n'
import { TileBoundary } from '../../hubTiles'
import type { Go } from '../../lib/hooks'
import { useGoals } from '../goals/data'
import { GoalsGlimpse } from '../goals/GoalsGlimpse'
import { ExploreCard } from '../help/Explore'
import { HintCard, HintPill } from '../help/Hint'
import { closeHint, useHubHelp } from '../help/useHelp'
import { useMoneyPrefs } from '../money/hooks'
import { SafeToSpend } from '../money/SafeToSpend'
import { RainNotice } from '../world/RainNotice'
import { TransitCard } from '../world/TransitCard'
import { MorningBriefSlot, ReviewPrompt } from './AiCards'
import { PinnedCountdowns } from './CountdownsSheet'
import { NowCard } from './NowCard'
import { openSheet } from './sheetStore'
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

/**
 * Your open goals. With none ever set, a tip to set one instead (one of the hub's tips:
 * features/help/hints.ts decides which show, two at most).
 */
function GoalsCard({ go }: HubCardProps) {
  const goals = useGoals()
  const help = useHubHelp()
  if (goals.some((g) => !g.done)) return <GoalsGlimpse go={go} />
  if (!help?.shown.includes('goals')) return null
  return (
    <HintCard
      icon={<Target size={16} strokeWidth={2.25} />}
      tone="bg-violet-500"
      title={t('Goals')}
      action={t('Set a goal')}
      onAction={() => go('tasks', { tab: 'goals' })}
      onClose={() => void closeHint('goals')}
      className="h-full"
    >
      {t('Set a goal and link it to habits and tasks to see your progress here.')}
    </HintCard>
  )
}

/** Safe to spend today, once there's a monthly budget to measure it against (before then, a tip). */
function SafeToSpendCard({ go, now }: HubCardProps) {
  const [prefs, , loaded] = useMoneyPrefs()
  const help = useHubHelp()
  if (!loaded) return null
  if ((prefs.budgets[''] ?? 0) > 0) return <SafeToSpend now={now} onOpen={() => go('money')} className="card w-full p-3.5 md:p-4" />
  if (!help?.shown.includes('safe-to-spend')) return null
  return (
    <HintCard
      icon={<ShieldCheck size={16} strokeWidth={2.25} />}
      tone="bg-emerald-500"
      title={t('Safe to spend')}
      action={t('Set a budget')}
      onAction={() => go('money', { tab: 'budget' })}
      onClose={() => void closeHint('safe-to-spend')}
      className="h-full"
    >
      {t('Set a monthly budget to see what’s safe to spend today.')}
    </HintCard>
  )
}

/** Pinned countdowns; with no countdowns at all, a tip to add one. */
function CountdownsCard({ now }: HubCardProps) {
  const help = useHubHelp()
  if (!help?.shown.includes('countdowns')) return <PinnedCountdowns now={now} />
  return (
    <HintPill icon={<Hourglass size={14} />} onClick={() => openSheet({ kind: 'countdowns', adding: true })} onClose={() => void closeHint('countdowns')}>
      {t('Pin a countdown to see it here')}
    </HintPill>
  )
}

/** TfL lines and stops (London only: it hides itself elsewhere). */
function TransitHubCard({ go }: HubCardProps) {
  return <TransitCard onOpen={() => go('life', { tab: 'transit' })} />
}

/**
 * The hub's cards, in order. Kept calm on a phone: most hide themselves when there's
 * nothing worth saying (no rain, not in London…). For someone new, goals, safe to spend
 * and countdowns show a small tip instead, and Explore Hub lists things to try; at most
 * two of those at once (features/help/hints.ts).
 */
export const HUB_CARDS: HubCard[] = [
  { id: 'countdowns', slot: 'top', Component: CountdownsCard },
  { id: 'now', slot: 'top', Component: NowCard },
  { id: 'explore', slot: 'top', Component: ExploreCard },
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
