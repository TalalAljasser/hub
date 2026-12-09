import { TabBar } from '../components/TabBar'
import { FAITH_TABS, type FaithId } from '../features/faith/faiths'
import { SectionOff } from '../features/profile/SectionOff'
import type { PageProps } from '../features/types'
import { useProfile } from '../lib/profile'

/** Faith: the tabs of the faith chosen in the profile (Islam for now). */
export function FaithPage({ go, params }: PageProps) {
  const [profile] = useProfile()
  // App already shows this when Faith is off; kept here so the page never renders without a faith.
  if (profile.faith === 'none') return <SectionOff route="prayer" go={go} />
  return <FaithTabs faith={profile.faith} go={go} params={params} />
}

function FaithTabs({ faith, go, params }: PageProps & { faith: FaithId }) {
  const tabs = FAITH_TABS[faith]
  const asked = params.get('tab')
  const tab = tabs.find((t) => t.value === asked) ?? tabs[0]

  return (
    <div className="mx-auto max-w-3xl">
      <TabBar
        label="Faith sections"
        className="mb-4"
        tabs={tabs}
        value={tab.value}
        // The first tab has no ?tab= in the address.
        onChange={(t) => go('prayer', t === tabs[0].value ? undefined : { tab: t })}
      />
      {tab.render({ go })}
    </div>
  )
}
