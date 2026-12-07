import { Segmented } from '../components/ui'
import type { PageProps } from '../features/types'
import { JournalTab } from '../features/life/Journal'
import { ListsTab } from '../features/life/Lists'
import { PeopleTab } from '../features/life/People'
import { RenewalsTab } from '../features/life/Renewals'
import { todayKey } from '../lib/dates'
import { useNow } from '../lib/hooks'

type Tab = 'journal' | 'lists' | 'people' | 'renewals'
const TABS: { value: Tab; label: string }[] = [
  { value: 'journal', label: 'Journal' },
  { value: 'lists', label: 'Lists' },
  { value: 'people', label: 'People' },
  { value: 'renewals', label: 'Renewals' },
]

export function LifePage({ go, params }: PageProps) {
  const now = useNow(60_000)
  const today = todayKey(now)
  const raw = params.get('tab')
  const tab: Tab = TABS.some((t) => t.value === raw) ? (raw as Tab) : 'journal'
  const listId = params.get('list')

  // The tab (and open list) live in the address, so tiles and reminders can link straight to them.
  const setTab = (t: Tab) => go('life', { tab: t })

  return (
    <div>
      <div className="mb-4 flex justify-center md:justify-start">
        <Segmented value={tab} onChange={setTab} options={TABS} />
      </div>
      {tab === 'journal' && <JournalTab key={today} today={today} />}
      {tab === 'lists' && <ListsTab listId={listId} onOpen={(id) => go('life', id ? { tab: 'lists', list: id } : { tab: 'lists' })} />}
      {tab === 'people' && <PeopleTab today={today} />}
      {tab === 'renewals' && <RenewalsTab today={today} go={go} />}
    </div>
  )
}
