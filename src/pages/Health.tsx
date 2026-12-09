import { Segmented } from '../components/ui'
import type { PageProps } from '../features/types'
import { BodyView } from '../features/health/BodyView'
import { FoodView } from '../features/health/FoodView'
import { HabitsView } from '../features/health/HabitsView'
import { TodayView } from '../features/health/TodayView'
import { WhoopView } from '../features/health/WhoopView'
import { WorkoutsView } from '../features/health/WorkoutsView'
import { useProfile } from '../lib/profile'

type Tab = 'today' | 'habits' | 'food' | 'workouts' | 'body' | 'whoop'

/** What happened when you came back from Whoop's sign-in page. */
const WHOOP_RESULT: Record<string, string> = {
  connected: 'Whoop is connected. 🎉',
  denied: 'Whoop wasn’t connected: access wasn’t allowed.',
  error: 'Couldn’t finish connecting to Whoop. Try again.',
  expired: 'That Whoop sign-in took too long. Try connecting again.',
}

export function HealthPage({ go, params }: PageProps) {
  const [profile, , loaded] = useProfile()
  const tabs: { value: Tab; label: string }[] = [
    { value: 'today', label: 'Today' },
    { value: 'habits', label: 'Habits' },
    { value: 'food', label: 'Food' },
    { value: 'workouts', label: 'Workouts' },
    ...(profile.appleHealth ? [{ value: 'body' as const, label: 'Body' }] : []),
    ...(profile.whoop ? [{ value: 'whoop' as const, label: 'Whoop' }] : []),
  ]
  const asked = params.get('tab')
  const tab: Tab = tabs.some((t) => t.value === asked) ? (asked as Tab) : 'today'
  // Wait for the profile, so a Body or Whoop link doesn't flash Today first.
  if (!loaded) return null

  return (
    <div>
      <div className="-mx-4 mb-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <Segmented value={tab} onChange={(t) => go('health', t === 'today' ? undefined : { tab: t })} options={tabs} />
      </div>
      {tab === 'today' && <TodayView go={go} />}
      {tab === 'habits' && <HabitsView />}
      {tab === 'food' && <FoodView />}
      {tab === 'workouts' && <WorkoutsView />}
      {tab === 'body' && <BodyView />}
      {tab === 'whoop' && WHOOP_RESULT[params.get('whoop') ?? ''] && (
        <p className="mb-4 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">{WHOOP_RESULT[params.get('whoop')!]}</p>
      )}
      {tab === 'whoop' && <WhoopView />}
    </div>
  )
}
