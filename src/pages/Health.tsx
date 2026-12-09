import { TabBar, type TabItem } from '../components/TabBar'
import type { PageProps } from '../features/types'
import { BodyView } from '../features/health/BodyView'
import { FoodView } from '../features/health/FoodView'
import { HabitsView } from '../features/health/HabitsView'
import { TodayView } from '../features/health/TodayView'
import { WhoopView } from '../features/health/WhoopView'
import { WorkoutsView } from '../features/health/WorkoutsView'
import { msg, t } from '../i18n'
import { useProfile } from '../lib/profile'

type Tab = 'today' | 'habits' | 'food' | 'workouts' | 'body' | 'whoop'

/** What happened when you came back from Whoop's sign-in page. */
const WHOOP_RESULT: Record<string, string> = {
  connected: msg('Whoop is connected. 🎉'),
  denied: msg('Whoop wasn’t connected: access wasn’t allowed.'),
  error: msg('Couldn’t finish connecting to Whoop. Try again.'),
  expired: msg('That Whoop sign-in took too long. Try connecting again.'),
}

export function HealthPage({ go, params }: PageProps) {
  const [profile, , loaded] = useProfile()
  const tabs: TabItem<Tab>[] = [
    { value: 'today', label: t('Today') },
    { value: 'habits', label: t('Habits') },
    { value: 'food', label: t('Food') },
    { value: 'workouts', label: t('Workouts') },
    ...(profile.appleHealth ? [{ value: 'body' as const, label: t('Body') }] : []),
    ...(profile.whoop ? [{ value: 'whoop' as const, label: 'Whoop' }] : []),
  ]
  const asked = params.get('tab')
  const tab: Tab = tabs.some((x) => x.value === asked) ? (asked as Tab) : 'today'
  // Wait for the profile, so a Body or Whoop link doesn't flash Today first.
  if (!loaded) return null

  return (
    <div>
      <TabBar label={t('Health sections')} className="mb-4" tabs={tabs} value={tab} onChange={(v) => go('health', v === 'today' ? undefined : { tab: v })} />
      {tab === 'today' && <TodayView go={go} />}
      {tab === 'habits' && <HabitsView />}
      {tab === 'food' && <FoodView />}
      {tab === 'workouts' && <WorkoutsView />}
      {tab === 'body' && <BodyView />}
      {tab === 'whoop' && WHOOP_RESULT[params.get('whoop') ?? ''] && (
        <p className="mb-4 rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-200">{t(WHOOP_RESULT[params.get('whoop')!])}</p>
      )}
      {tab === 'whoop' && <WhoopView />}
    </div>
  )
}
