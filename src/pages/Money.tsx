import { useState } from 'react'
import { Segmented } from '../components/ui'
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
import { todayKey } from '../lib/dates'
import { useNow } from '../lib/hooks'

type Tab = 'spending' | 'budget' | 'savings' | 'ious' | 'subscriptions' | 'import'
const TABS: Tab[] = ['spending', 'budget', 'savings', 'ious', 'subscriptions', 'import']

function asTab(v: string | null): Tab {
  return TABS.includes(v as Tab) ? (v as Tab) : 'spending'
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

      <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'spending', label: 'Spending' },
            { value: 'budget', label: 'Budget' },
            { value: 'savings', label: 'Savings' },
            { value: 'ious', label: 'IOUs' },
            {
              value: 'subscriptions',
              label: (
                <>
                  <span className="sm:hidden">Subs</span>
                  <span className="hidden sm:inline">Subscriptions</span>
                </>
              ),
            },
            { value: 'import', label: 'Import' },
          ]}
        />
      </div>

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
