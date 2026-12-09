import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '../components/ui'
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
import { haptic } from '../lib/haptics'
import { useNow } from '../lib/hooks'

type Tab = 'spending' | 'budget' | 'savings' | 'ious' | 'subscriptions' | 'import'
const TABS: Tab[] = ['spending', 'budget', 'savings', 'ious', 'subscriptions', 'import']

function asTab(v: string | null): Tab {
  return TABS.includes(v as Tab) ? (v as Tab) : 'spending'
}

const LABELS: Record<Tab, ReactNode> = {
  spending: 'Spending',
  budget: 'Budget',
  savings: 'Savings',
  ious: 'IOUs',
  subscriptions: (
    <>
      <span className="sm:hidden">Subs</span>
      <span className="hidden sm:inline">Subscriptions</span>
    </>
  ),
  import: 'Import',
}

/** The tabs: on a phone the row scrolls sideways and keeps the open tab in view. */
function TabRow({ value, onChange }: { value: Tab; onChange: (t: Tab) => void }) {
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [value])

  return (
    <nav aria-label="Money" className="-mx-4 scroll-px-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
      <div className="inline-flex gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
        {TABS.map((t) => (
          <button
            key={t}
            ref={t === value ? active : undefined}
            type="button"
            aria-current={t === value ? 'page' : undefined}
            onClick={() => {
              if (t !== value) haptic()
              onChange(t)
            }}
            className={cx(
              'rounded-md px-3 py-1 text-sm font-medium whitespace-nowrap transition duration-150 select-none active:scale-95',
              t === value
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100',
            )}
          >
            {LABELS[t]}
          </button>
        ))}
      </div>
    </nav>
  )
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

      <TabRow value={tab} onChange={setTab} />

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
