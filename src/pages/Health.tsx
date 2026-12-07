import { Segmented } from '../components/ui'
import type { PageProps } from '../features/types'
import { HabitsView } from '../features/health/HabitsView'
import { WhoopView } from '../features/health/WhoopView'
import { WorkoutsView } from '../features/health/WorkoutsView'

type Tab = 'habits' | 'workouts' | 'whoop'

/** What happened when you came back from Whoop's sign-in page. */
const WHOOP_RESULT: Record<string, string> = {
  connected: 'Whoop is connected. 🎉',
  denied: 'Whoop wasn’t connected: access wasn’t allowed.',
  error: 'Couldn’t finish connecting to Whoop. Try again.',
  expired: 'That Whoop sign-in took too long. Try connecting again.',
}

const TABS: { value: Tab; label: string }[] = [
  { value: 'habits', label: 'Habits' },
  { value: 'workouts', label: 'Workouts' },
  { value: 'whoop', label: 'Whoop' },
]

export function HealthPage({ go, params }: PageProps) {
  const asked = params.get('tab')
  const tab: Tab = TABS.some((t) => t.value === asked) ? (asked as Tab) : 'habits'

  return (
    <div>
      <div className="mb-4">
        <Segmented value={tab} onChange={(t) => go('health', { tab: t })} options={TABS} />
      </div>
      {tab === 'habits' && <HabitsView />}
      {tab === 'workouts' && <WorkoutsView />}
      {tab === 'whoop' && WHOOP_RESULT[params.get('whoop') ?? ''] && (
        <p className="mb-4 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">{WHOOP_RESULT[params.get('whoop')!]}</p>
      )}
      {tab === 'whoop' && <WhoopView go={go} />}
    </div>
  )
}
