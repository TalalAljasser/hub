import { ChevronDown, HandCoins, Plus, Split, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { SwipeRow } from '../../components/SwipeRow'
import { removeWithUndo } from '../../components/Toast'
import { Button, Empty, IconButton, cx } from '../../components/ui'
import { formatDateFns, t } from '../../i18n'
import { fromKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { MoneyPrefs } from '../../lib/prefs'
import type { IOU } from '../../types'
import { formatMoney } from './format'
import { AddIouSheet, SettleSheet, SplitSheet } from './IouSheets'
import { balances, totals, type PersonBalance } from './ious'
import { useIous } from './iouStore'
import { Approx } from './second'

const remove = (id: string) => void removeWithUndo('ious', id, t('IOU deleted'))

/** "Owes you £15", "You owe £12.50 · owes you SAR 40", "All square" */
function netText(b: PersonBalance): string {
  const parts = b.nets
    .filter((n) => n.net !== 0)
    .map((n) => (n.net > 0 ? t('owes you {amount}', { amount: formatMoney(n.net, n.currency) }) : t('you owe {amount}', { amount: formatMoney(-n.net, n.currency) })))
  if (!parts.length) return t('All square')
  const text = parts.join(' · ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function IousTab({ prefs, now }: { prefs: MoneyPrefs; now: Date }) {
  const cur = prefs.currency
  const ious = useIous()
  const list = useMemo(() => balances(ious ?? []), [ious])
  const sum = useMemo(() => totals(list, cur), [list, cur])
  const others = useMemo(() => [...new Set(list.flatMap((b) => b.nets.map((n) => n.currency)))].filter((c) => c !== cur), [list, cur])
  const settled = useMemo(() => (ious ?? []).filter((i) => i.settled).sort((a, b) => b.updatedAt - a.updatedAt), [ious])
  const [sheet, setSheet] = useState<'add' | 'split' | null>(null)
  const [settling, setSettling] = useState<PersonBalance | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [showSettled, setShowSettled] = useState(false)
  const openSheet = (s: 'add' | 'split') => {
    haptic()
    setSheet(s)
  }

  return (
    <div className="space-y-4">
      <section className="card p-4" aria-label={t('IOUs total')}>
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('Owed to you')}</p>
            <p className="truncate text-2xl leading-tight font-bold tabular-nums text-emerald-700 dark:text-emerald-400">{formatMoney(sum.owedToMe, cur)}</p>
            <Approx amount={sum.owedToMe} currency={cur} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('You owe')}</p>
            <p className={cx('truncate text-2xl leading-tight font-bold tabular-nums', sum.iOwe > 0 && 'text-amber-700 dark:text-amber-400')}>{formatMoney(sum.iOwe, cur)}</p>
            <Approx amount={sum.iOwe} currency={cur} />
          </div>
        </div>
        {others.length > 0 && (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {others
              .map((c) => {
                const sum = totals(list, c)
                return [
                  sum.owedToMe > 0 && t('{amount} owed to you', { amount: formatMoney(sum.owedToMe, c) }),
                  sum.iOwe > 0 && t('you owe {amount}', { amount: formatMoney(sum.iOwe, c) }),
                ]
                  .filter(Boolean)
                  .join(t(', '))
              })
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
        <div className="mt-3 flex gap-2">
          <Button variant="primary" className="flex-1" onClick={() => openSheet('split')}>
            <Split size={15} /> {t('Split a bill')}
          </Button>
          <Button className="flex-1" onClick={() => openSheet('add')}>
            <Plus size={15} /> {t('Add IOU')}
          </Button>
        </div>
      </section>

      {ious === undefined ? (
        <div className="h-24" />
      ) : list.length === 0 ? (
        <section className="card">
          <Empty icon={<HandCoins size={36} />} title={t('Nobody owes anybody')}>
            {t('Split a bill with friends, or note money you lent or borrowed, and settle up later.')}
          </Empty>
        </section>
      ) : (
        <ul className="space-y-3">
          {list.map((b) => {
            const expanded = openKey === b.key
            const owed = b.nets.some((n) => n.net > 0)
            return (
              <li key={b.key} className="card overflow-hidden">
                <div className="flex items-center gap-3 p-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {b.name.charAt(0).toUpperCase()}
                  </span>
                  <button type="button" onClick={() => setOpenKey(expanded ? null : b.key)} aria-expanded={expanded} className="min-w-0 flex-1 text-start">
                    <span className="flex items-center gap-1 font-semibold">
                      <span className="truncate">{b.name}</span>
                      <ChevronDown size={14} className={cx('shrink-0 text-slate-400 transition', expanded && 'rotate-180')} />
                    </span>
                    <span className={cx('block truncate text-sm tabular-nums', owed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}>{netText(b)}</span>
                  </button>
                  <Button
                    size="sm"
                    onClick={() => {
                      haptic()
                      setSettling(b)
                    }}
                  >
                    {t('Settle up')}
                  </Button>
                </div>
                {expanded && (
                  <ul className="border-t border-slate-100 dark:border-slate-800">
                    {b.items.map((i) => (
                      <li key={i.id}>
                        <SwipeRow
                          className="bg-white dark:bg-slate-900"
                          left={{ label: t('Delete'), icon: <Trash2 size={16} />, tone: 'bg-rose-500', onAction: () => remove(i.id) }}
                        >
                          <IouRow iou={i} />
                        </SwipeRow>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {list.length > 0 && <p className="px-1 text-xs text-slate-400 dark:text-slate-500">{t('Tap a name to see each IOU; swipe one left to delete it.')}</p>}

      {settled.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowSettled((v) => !v)}
            aria-expanded={showSettled}
            className="flex items-center gap-1 px-1 text-xs font-medium text-slate-500 dark:text-slate-400"
          >
            {t('Settled ({count})', { count: settled.length })} <ChevronDown size={13} className={cx('transition', showSettled && 'rotate-180')} />
          </button>
          {showSettled && (
            <ul className="card mt-2 divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">
              {settled.slice(0, 30).map((i) => (
                <li key={i.id}>
                  <SwipeRow
                    className="bg-white dark:bg-slate-900"
                    left={{ label: t('Delete'), icon: <Trash2 size={16} />, tone: 'bg-rose-500', onAction: () => remove(i.id) }}
                  >
                    <IouRow iou={i} showName />
                  </SwipeRow>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {sheet === 'add' && <AddIouSheet prefs={prefs} now={now} onClose={() => setSheet(null)} />}
      {sheet === 'split' && <SplitSheet prefs={prefs} now={now} onClose={() => setSheet(null)} />}
      {settling && <SettleSheet balance={settling} now={now} onClose={() => setSettling(null)} />}
    </div>
  )
}

function IouRow({ iou: i, showName }: { iou: IOU; showName?: boolean }) {
  const theyOwe = i.direction === 'theyOwe'
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">
          {showName ? t('{name}: {what}', { name: i.person, what: i.note || (theyOwe ? t('Owes you') : t('You owe')) }) : i.note || (theyOwe ? t('Owes you') : t('You owe'))}
        </span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">
          {formatDateFns(fromKey(i.date), 'd MMM yyyy')} · {i.settled ? t('settled') : theyOwe ? t('owes you') : t('you owe')}
        </span>
      </span>
      <span
        className={cx(
          'shrink-0 text-sm font-medium tabular-nums',
          i.settled ? 'text-slate-400 line-through dark:text-slate-500' : theyOwe ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400',
        )}
      >
        {formatMoney(i.amount, i.currency)}
      </span>
      {/* Swiping isn't possible by keyboard or screen reader. */}
      <IconButton label={t('Delete {name}', { name: i.note || i.person })} className="-my-1 -me-2 shrink-0" onClick={() => remove(i.id)}>
        <Trash2 size={15} />
      </IconButton>
    </div>
  )
}
