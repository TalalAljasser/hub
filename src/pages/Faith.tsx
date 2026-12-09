import { Moon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Button, Empty, Segmented } from '../components/ui'
import { FAITH_TABS, type FaithId } from '../features/faith/faiths'
import type { PageProps } from '../features/types'
import { haptic } from '../lib/haptics'
import { useProfile } from '../lib/profile'

/** Faith: the tabs of the faith chosen in the profile (Islam for now). */
export function FaithPage({ go, params }: PageProps) {
  const [profile, setProfile] = useProfile()

  if (profile.faith === 'none') {
    return (
      <Empty icon={<Moon size={36} />} title="Faith is turned off">
        Prayer times, Quran, fasting and zakat show here when it’s on.
        <div className="mt-4">
          <Button
            variant="primary"
            onClick={() => {
              haptic()
              void setProfile({ faith: 'islam' })
            }}
          >
            Turn on Islamic features
          </Button>
        </div>
      </Empty>
    )
  }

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
      <div ref={bar} className="relative -mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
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
