import { useState } from 'react'
import { TabBar, type TabItem } from '../components/TabBar'
import { BudgetTab } from '../features/money/BudgetTab'
import { ImportTab } from '../features/money/ImportTab'
import { IousTab } from '../features/money/IousTab'
import { QuickAdd } from '../features/money/QuickAdd'
import { SavingsTab } from '../features/money/SavingsTab'
import { SettingsSheet } from '../features/money/SettingsSheet'
import { SpendingTab } from '../features/money/SpendingTab'
import { SubscriptionsTab } from '../features/money/SubscriptionsTab'
import { monthOf } from '../features/money/calc'
import { useMoneyPrefs, useRollRenewals } from '../features/money/hooks'
import type { PageProps } from '../features/types'
import { msg, t } from '../i18n'
import { todayKey } from '../lib/dates'
import { useNow } from '../lib/hooks'

type Tab = 'spending' | 'budget' | 'savings' | 'ious' | 'subscriptions' | 'import'
const TABS: TabItem<Tab>[] = [
  { value: 'spending', label: msg('Spending') },
  { value: 'budget', label: msg('Budget') },
  { value: 'savings', label: msg('Savings') },
  { value: 'ious', label: msg('IOUs') },
  { value: 'subscriptions', label: msg('Subscriptions') },
  { value: 'import', label: msg('Import') },
]

function asTab(v: string | null): Tab {
  return TABS.find((t) => t.value === v)?.value ?? 'spending'
}

export function MoneyPage({ go, params }: PageProps) {
  const now = useNow(60_000)
  const today = todayKey(now)
  const [prefs, updatePrefs] = useMoneyPrefs()
  const paramTab = params.get('tab')
  const [tab, setTab] = useState<Tab>(() => asTab(paramTab))
  const [seenParam, setSeenParam] = useState(paramTab)
  // The month shown: this month (following the clock, so it moves on at midnight on the 1st) unless another was picked.
  const current = monthOf(now)
  const [picked, setPicked] = useState<string | null>(null)
  const month = picked ?? current
  const setMonth = (m: string) => setPicked(m === current ? null : m)
  const [settings, setSettings] = useState(false)
  useRollRenewals(today)

  // Opening Money again with a different ?tab= (e.g. from a tile) switches tab.
  if (paramTab !== seenParam) {
    setSeenParam(paramTab)
    setTab(asTab(paramTab))
  }

  return (
    <div className="space-y-4">
      <QuickAdd
        prefs={prefs}
        onAdded={(e) => {
          // Show what was just added if another month is open.
          if (tab === 'spending' && e.date.slice(0, 7) !== month) setMonth(e.date.slice(0, 7))
        }}
      />

      <TabBar label={t('Money sections')} tabs={TABS.map((x) => ({ ...x, label: t(x.label) }))} value={tab} onChange={setTab} />

      {tab === 'spending' && (
        <SpendingTab
          prefs={prefs}
          month={month}
          setMonth={setMonth}
          now={now}
          onSettings={() => setSettings(true)}
          onBudget={() => setTab('budget')}
        />
      )}
      {tab === 'budget' && (
        <BudgetTab
          prefs={prefs}
          update={updatePrefs}
          month={month}
          setMonth={setMonth}
          now={now}
          onSettings={() => setSettings(true)}
        />
      )}
      {tab === 'savings' && <SavingsTab prefs={prefs} now={now} />}
      {tab === 'ious' && <IousTab prefs={prefs} now={now} />}
      {tab === 'subscriptions' && <SubscriptionsTab prefs={prefs} now={now} go={go} />}
      {tab === 'import' && (
        <ImportTab
          prefs={prefs}
          bankResult={params.get('bank')}
          onDone={(m) => {
            setMonth(m)
            setTab('spending')
          }}
        />
      )}

      <SettingsSheet open={settings} prefs={prefs} update={updatePrefs} onClose={() => setSettings(false)} />
    </div>
  )
}
