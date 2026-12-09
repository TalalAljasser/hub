import { useEffect, useRef } from 'react'
import { Segmented } from '../components/ui'
import { FAITH_TABS, type FaithId } from '../features/faith/faiths'
import { SectionOff } from '../features/profile/SectionOff'
import type { PageProps } from '../features/types'
import { haptic } from '../lib/haptics'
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
  const bar = useRef<HTMLDivElement>(null)
  const index = tabs.indexOf(tab)

  // On a phone the tabs scroll sideways: keep the open one in view.
  useEffect(() => {
    const box = bar.current
    const btn = box?.querySelectorAll('button')[index]
    if (box && btn) box.scrollTo({ left: btn.offsetLeft - (box.clientWidth - btn.offsetWidth) / 2, behavior: 'smooth' })
  }, [index])

  return (
    <div className="mx-auto max-w-3xl">
      <div ref={bar} className="relative -mx-4 mb-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:px-0">
        <Segmented
          value={tab.value}
          onChange={(t) => {
            haptic()
            go('prayer', t === tabs[0].value ? undefined : { tab: t })
          }}
          options={tabs.map((t) => ({ value: t.value, label: t.label }))}
        />
      </div>
      {tab.render({ go })}
    </div>
  )
}
