import { useEffect, useRef } from 'react'
import { cx } from '../components/ui'
import type { PageProps } from '../features/types'
import { InsightsTab } from '../features/life/InsightsTab'
import { JournalTab } from '../features/life/Journal'
import { ListsTab } from '../features/life/Lists'
import { MediaTab } from '../features/life/MediaTab'
import { ParcelsTab } from '../features/life/ParcelsTab'
import { PeopleTab } from '../features/life/People'
import { RenewalsTab } from '../features/life/Renewals'
import { TripsTab } from '../features/life/TripsTab'
import { VaultTab } from '../features/life/VaultTab'
import { GettingAround } from '../features/world/GettingAround'
import { todayKey } from '../lib/dates'
import { haptic } from '../lib/haptics'
import { useNow } from '../lib/hooks'
import { inLondon, useProfile } from '../lib/profile'

type Tab = 'journal' | 'people' | 'lists' | 'trips' | 'transit' | 'media' | 'parcels' | 'renewals' | 'vault' | 'insights'
const TABS: { value: Tab; label: string }[] = [
  { value: 'journal', label: 'Journal' },
  { value: 'people', label: 'People' },
  { value: 'lists', label: 'Lists' },
  { value: 'trips', label: 'Trips' },
  { value: 'transit', label: 'Getting around' },
  { value: 'media', label: 'Watch & read' },
  { value: 'parcels', label: 'Parcels' },
  { value: 'renewals', label: 'Renewals' },
  { value: 'vault', label: 'Vault' },
  { value: 'insights', label: 'Insights' },
]

export function LifePage({ go, params }: PageProps) {
  const now = useNow(60_000)
  const today = todayKey(now)
  const [profile] = useProfile()
  const raw = params.get('tab')
  const tab: Tab = TABS.some((t) => t.value === raw) ? (raw as Tab) : 'journal'
  // Getting around is London's TfL; it shows only there (or when linked to directly).
  const tabs = TABS.filter((t) => t.value !== 'transit' || inLondon(profile) || tab === 'transit')
  const listId = params.get('list')
  const tripId = params.get('trip')

  // The tab (and open list or trip) live in the address, so tiles and reminders can link straight to them.
  const setTab = (t: Tab) => {
    if (t !== tab) haptic()
    go('life', { tab: t })
  }

  return (
    <div>
      <TabRow tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'journal' && <JournalTab key={today} today={today} />}
      {tab === 'people' && <PeopleTab today={today} />}
      {tab === 'lists' && <ListsTab listId={listId} onOpen={(id) => go('life', id ? { tab: 'lists', list: id } : { tab: 'lists' })} />}
      {tab === 'trips' && <TripsTab today={today} tripId={tripId} go={go} onOpen={(id) => go('life', id ? { tab: 'trips', trip: id } : { tab: 'trips' })} />}
      {tab === 'transit' && <GettingAround />}
      {tab === 'media' && <MediaTab />}
      {tab === 'parcels' && <ParcelsTab today={today} />}
      {tab === 'renewals' && <RenewalsTab today={today} go={go} />}
      {tab === 'vault' && <VaultTab />}
      {tab === 'insights' && <InsightsTab today={today} />}
    </div>
  )
}

/** Life's tabs: one scrolling row on a phone, wrapping onto the page width on bigger screens. */
function TabRow({ tabs, value, onChange }: { tabs: { value: Tab; label: string }[]; value: Tab; onChange: (t: Tab) => void }) {
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [value])

  return (
    <nav aria-label="Life" className="-mx-4 mb-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
      <div className="inline-flex gap-0.5 rounded-lg bg-slate-100 p-0.5 md:flex-wrap dark:bg-slate-800">
        {tabs.map((t) => (
          <button
            key={t.value}
            ref={t.value === value ? active : undefined}
            type="button"
            aria-current={t.value === value ? 'page' : undefined}
            onClick={() => onChange(t.value)}
            className={cx(
              'rounded-md px-3 py-1 text-sm font-medium whitespace-nowrap transition',
              t.value === value
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
    </nav>
  )
}
