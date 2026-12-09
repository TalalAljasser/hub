import { TabBar, type TabItem } from '../components/TabBar'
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
import { msg, t } from '../i18n'
import { todayKey } from '../lib/dates'
import { useNow } from '../lib/hooks'
import { inLondon, useProfile } from '../lib/profile'

type Tab = 'journal' | 'people' | 'lists' | 'trips' | 'transit' | 'media' | 'parcels' | 'renewals' | 'vault' | 'insights'
const TABS: TabItem<Tab>[] = [
  { value: 'journal', label: msg('Journal') },
  { value: 'people', label: msg('People') },
  { value: 'lists', label: msg('Lists') },
  { value: 'trips', label: msg('Trips') },
  { value: 'transit', label: msg('Getting around') },
  { value: 'media', label: msg('Watch & read') },
  { value: 'parcels', label: msg('Parcels') },
  { value: 'renewals', label: msg('Renewals') },
  { value: 'vault', label: msg('Vault') },
  { value: 'insights', label: msg('Insights') },
]

export function LifePage({ go, params }: PageProps) {
  const now = useNow(60_000)
  const today = todayKey(now)
  const [profile] = useProfile()
  const raw = params.get('tab')
  const tab: Tab = TABS.some((x) => x.value === raw) ? (raw as Tab) : 'journal'
  // Getting around is London's TfL; it shows only there (or when linked to directly).
  const tabs = TABS.filter((x) => x.value !== 'transit' || inLondon(profile) || tab === 'transit').map((x) => ({ ...x, label: t(x.label) }))
  const listId = params.get('list')
  const tripId = params.get('trip')

  return (
    <div>
      {/* The tab (and open list or trip) live in the address, so tiles and reminders can link straight to them. */}
      <TabBar label={t('Life sections')} className="mb-4" tabs={tabs} value={tab} onChange={(v) => go('life', { tab: v })} />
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
