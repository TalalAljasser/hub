import { Segmented } from '../components/ui'
import { DhikrTab } from '../features/faith/DhikrTab'
import { FastingTab } from '../features/faith/FastingTab'
import { QiblaTab } from '../features/faith/QiblaTab'
import { QuranTab } from '../features/faith/QuranTab'
import type { PageProps } from '../features/types'
import { PrayerPage } from './Prayer'

type Tab = 'prayer' | 'qibla' | 'dhikr' | 'quran' | 'fasting'

const TABS: { value: Tab; label: string }[] = [
  { value: 'prayer', label: 'Prayer' },
  { value: 'qibla', label: 'Qibla' },
  { value: 'dhikr', label: 'Dhikr' },
  { value: 'quran', label: 'Quran' },
  { value: 'fasting', label: 'Fasting' },
]

export function FaithPage({ go, params }: PageProps) {
  const asked = params.get('tab')
  const tab: Tab = TABS.some((t) => t.value === asked) ? (asked as Tab) : 'prayer'

  return (
    <div className="mx-auto max-w-3xl">
      <div className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <Segmented value={tab} onChange={(t) => go('prayer', t === 'prayer' ? undefined : { tab: t })} options={TABS} />
      </div>
      {tab === 'prayer' && <PrayerPage go={go} />}
      {tab === 'qibla' && <QiblaTab go={go} />}
      {tab === 'dhikr' && <DhikrTab />}
      {tab === 'quran' && <QuranTab />}
      {tab === 'fasting' && <FastingTab go={go} />}
    </div>
  )
}
