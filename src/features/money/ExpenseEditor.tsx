import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { db } from '../../db'
import { Button, Field, Segmented, Sheet, Toggle } from '../../components/ui'
import { t, tn } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { MoneyPrefs } from '../../lib/prefs'
import { useProfile } from '../../lib/profile'
import type { Expense } from '../../types'
import { learnCategory } from './aiCategories'
import { AMOUNT_MISSING, showNote } from './applepay'
import { INCOME, OTHER, categoryLabel, findCategory } from './categories'
import { parseTyped } from './csv'
import { currencyOptions, formatExpense, formatMoney, round } from './format'
import { convert, useRates } from './fx'
import { removeExpenses, saveExpense } from './store'

/** Edit (or add, when createdAt is 0) one expense. */
export function ExpenseEditor({ expense, prefs, onClose }: { expense: Expense | null; prefs: MoneyPrefs; onClose: () => void }) {
  return expense ? <Editor key={expense.id} expense={expense} prefs={prefs} onClose={onClose} /> : null
}

type Kind = 'out' | 'in'

function sameNote(a?: string, b?: string): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()
}

function Editor({ expense, prefs, onClose }: { expense: Expense; prefs: MoneyPrefs; onClose: () => void }) {
  const isNew = !expense.createdAt
  const [kind, setKind] = useState<Kind>(expense.amount < 0 ? 'in' : 'out')
  const [amountText, setAmountText] = useState(expense.amount ? String(round(Math.abs(expense.amount))) : '')
  const [note, setNote] = useState(expense.note ?? '')
  const [category, setCategory] = useState(expense.category)
  const [date, setDate] = useState(expense.date)
  const [currency, setCurrency] = useState(expense.currency)
  const [applyAll, setApplyAll] = useState(true)
  const [counted, setCounted] = useState(!expense.excluded)
  // New ones are converted by default; older ones stay as they are unless you tick it.
  const [convertIt, setConvertIt] = useState(isNew)
  const rates = useRates(prefs.currency)
  const [profile] = useProfile()
  const second = profile.secondCurrency?.toUpperCase() || ''

  const value = Math.abs(parseTyped(amountText))
  const valid = Number.isFinite(value) && value > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date)

  const categories = useMemo(() => {
    const list = [...prefs.categories]
    if (!list.includes(INCOME)) list.push(INCOME)
    if (expense.category && !list.includes(expense.category)) list.push(expense.category)
    return list
  }, [prefs.categories, expense.category])

  // Changing the category of "STARBUCKS" can change the other Starbucks ones too.
  const similar =
    useLiveQuery(
      () =>
        isNew || !expense.note || category === expense.category
          ? []
          : db.expenses.filter((e) => e.id !== expense.id && e.category !== category && sameNote(e.note, expense.note)).toArray(),
      [isNew, expense.id, expense.note, expense.category, category],
    ) ?? []

  // In another currency with a known rate: it can be saved converted, so it counts in totals.
  const converted = currency !== prefs.currency && valid ? convert(value, currency, prefs.currency, rates) : null
  const amountChanged = currency !== expense.currency || round(value) !== round(Math.abs(expense.amount))

  async function save() {
    if (!valid) return
    // An Apple Pay tap that came without an amount: once it's filled in, drop the "amount missing" label.
    const text = expense.amount === 0 ? note.trim().replace(` · ${AMOUNT_MISSING}`, '') : note.trim()
    const sign = kind === 'in' ? -1 : 1
    const row: Expense = { ...expense, amount: sign * value, note: text || undefined, category, date, currency, excluded: counted ? 0 : 1 }
    if (convertIt && converted !== null) {
      row.amount = sign * converted
      row.currency = prefs.currency
      row.originalAmount = sign * round(value)
      row.originalCurrency = currency
    } else if (amountChanged) {
      // Typed again by hand: what was converted before no longer applies.
      delete row.originalAmount
      delete row.originalCurrency
    }
    await saveExpense(row)
    if (applyAll && similar.length) {
      const now = Date.now()
      await db.expenses.bulkUpdate(similar.map((e) => ({ key: e.id, changes: { category, updatedAt: now } })))
    }
    // You filed this shop somewhere else: remember it for next time (Claude never overrides you).
    if (!isNew && category !== expense.category && category !== INCOME && row.amount > 0) await learnCategory([expense.note], category)
    haptic('success')
    onClose()
  }

  async function remove() {
    onClose()
    await removeExpenses(expense.id, expense.note ? t('Deleted “{name}”', { name: showNote(expense.note) }) : t('Expense deleted'))
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={isNew ? t('Add expense') : t('Edit expense')}
      footer={
        <>
          {isNew ? (
            <span />
          ) : (
            <Button variant="danger" onClick={remove}>
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" onClick={save} disabled={!valid}>
              {t('Save')}
            </Button>
          </div>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Segmented
          value={kind}
          onChange={(k) => {
            setKind(k)
            if (k === 'in' && isNew) setCategory(findCategory(INCOME, prefs.categories) ?? INCOME)
            if (k === 'out' && category === INCOME) setCategory(findCategory(OTHER, prefs.categories) ?? prefs.categories[0] ?? OTHER)
          }}
          options={[
            { value: 'out', label: t('Spent') },
            { value: 'in', label: t('Money in') },
          ]}
        />
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label={t('Amount')}>
            <input
              className="field text-base font-semibold tabular-nums"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              inputMode="decimal"
              placeholder="0.00"
              autoFocus={isNew}
            />
          </Field>
          <Field label={t('Currency')}>
            <select className="field" value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {currencyOptions(currency).concat(second && !currencyOptions(currency).includes(second) ? [second] : []).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {converted !== null && (
          <label className="-mt-1 flex items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-accent-600" checked={convertIt} onChange={(e) => setConvertIt(e.target.checked)} />
            <span>
              {t('Save as {amount} so it counts in your totals', { amount: formatMoney(converted, prefs.currency) })}
              <span className="block text-xs text-slate-500 dark:text-slate-400">
                {rates
                  ? t('At the {date} rate. Off: kept in {code}, shown separately.', { date: rates.date, code: currency })
                  : t('At the latest rate. Off: kept in {code}, shown separately.', { code: currency })}
              </span>
            </span>
          </label>
        )}
        {expense.originalCurrency && expense.originalAmount !== undefined && !amountChanged && (
          <p className="-mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t('Typed as {amount}, saved in {code}.', { amount: formatExpense(expense.originalAmount, expense.originalCurrency), code: expense.currency })}
          </p>
        )}
        <Field label={t('Note')}>
          <input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. Coffee with Alex')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Category')}>
            <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Date')}>
            <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {similar.length > 0 && (
          <label className="flex items-start gap-2.5 rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/50">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 shrink-0 accent-accent-600"
              checked={applyAll}
              onChange={(e) => setApplyAll(e.target.checked)}
            />
            <span>
              {tn(similar.length, 'Also file the {n} other “{note}” expense under {category}', 'Also file the {n} other “{note}” expenses under {category}', {
                note: showNote(expense.note),
                category: categoryLabel(category),
              })}
            </span>
          </label>
        )}
        <div className="flex items-center justify-between gap-4 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
          <div className="min-w-0">
            <p className="text-sm font-medium">{t('Count in totals')}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('Turn off for transfers between your own accounts, refunds you’re owed, etc.')}</p>
          </div>
          <Toggle label={t('Count in totals')} checked={counted} onChange={setCounted} />
        </div>
        {expense.source === 'import' && (
          <p className="text-xs text-slate-400 dark:text-slate-500">{expense.via ? t('From your {account} account.', { account: expense.via }) : t('Imported from a bank statement.')}</p>
        )}
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
