import { CalendarDays, Camera, ChevronDown, Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, Chip, cx } from '../../components/ui'
import { AI_CONFIGURED } from '../../lib/ai'
import { relativeDay } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { MoneyPrefs } from '../../lib/prefs'
import type { Expense } from '../../types'
import { openSheet } from '../hub/sheetStore'
import { ServerGated } from '../profile/ServerNote'
import { INCOME } from './categories'
import { formatExpense } from './format'
import { convert, loadRates } from './fx'
import { useSecondCurrency } from './hooks'
import { parseQuickAdd } from './parse'
import { addExpense, deleteExpense } from './store'
import { CategoryIcon } from './ui'

/** One text box: "coffee 4.50", "uber 12", "+1500 salary". */
export function QuickAdd({ prefs, onAdded }: { prefs: MoneyPrefs; onAdded?: (e: Expense) => void }) {
  const [text, setText] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [last, setLast] = useState<Expense | null>(null)
  // Typing in the second currency (e.g. EUR): it's converted to the main one when saved.
  const second = useSecondCurrency(prefs.currency)
  const [inSecond, setInSecond] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const preview = useMemo(() => (text.trim() ? parseQuickAdd(text, prefs.categories) : null), [text, prefs.categories])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const chosen = category ?? preview?.category ?? ''
  const options = useMemo(() => {
    const list = [...prefs.categories]
    if (preview && preview.amount < 0 && !list.includes(INCOME)) list.push(INCOME)
    if (chosen && !list.includes(chosen)) list.push(chosen)
    return list
  }, [prefs.categories, preview, chosen])
  const currencyOf = (typed?: string) => typed ?? (second && inSecond ? second.code : prefs.currency)
  const previewCur = preview ? currencyOf(preview.currency) : prefs.currency
  const previewMain = preview && second && previewCur === second.code ? convert(preview.amount, previewCur, prefs.currency, second.rates) : null

  async function submit() {
    const entry = parseQuickAdd(text, prefs.categories)
    if (!entry) return
    setText('')
    setCategory(null)
    const typed = currencyOf(entry.currency)
    // The second currency is saved converted (keeping what was typed), so it counts in totals.
    const isSecond = !!second && typed === second.code
    const rates = isSecond ? (second.rates ?? (await loadRates(prefs.currency).catch(() => null))) : null
    const main = isSecond ? convert(entry.amount, typed, prefs.currency, rates) : null
    if (isSecond && main === null) toast(`No exchange rate yet, so it’s kept in ${typed} and shown separately.`)
    const e = await addExpense({
      amount: main ?? entry.amount,
      currency: main !== null ? prefs.currency : typed,
      ...(main !== null ? { originalAmount: entry.amount, originalCurrency: typed } : {}),
      category: category ?? entry.category,
      note: entry.note,
      date: entry.date,
      source: 'manual',
    })
    haptic('success')
    setLast(e)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setLast(null), 6000)
    onAdded?.(e)
  }

  async function undo() {
    if (!last) return
    window.clearTimeout(timer.current)
    await deleteExpense(last.id)
    setLast(null)
  }

  return (
    <section className="card p-3 md:p-4" aria-label="Add spending">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="relative min-w-0 flex-1">
          <Plus size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <input
            className="field pl-9"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              if (!e.target.value.trim()) setCategory(null)
            }}
            placeholder="coffee 4.50 · +1500 salary"
            aria-label="What did you spend, and how much?"
            enterKeyHint="done"
            autoComplete="off"
          />
        </div>
        {AI_CONFIGURED && (
          <ServerGated>
            <button
              type="button"
              onClick={() => {
                haptic()
                openSheet({ kind: 'snap', mode: 'receipt' })
              }}
              title="Snap a receipt"
              aria-label="Snap a receipt"
              className="flex shrink-0 items-center justify-center rounded-lg bg-slate-100 px-2.5 text-slate-600 transition hover:bg-slate-200 active:scale-95 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <Camera size={17} />
            </button>
          </ServerGated>
        )}
        {second && (
          <button
            type="button"
            onClick={() => {
              haptic()
              setInSecond((v) => !v)
            }}
            aria-pressed={inSecond}
            aria-label={`Amounts in ${inSecond ? second.code : prefs.currency}. Switch to ${inSecond ? prefs.currency : second.code}`}
            className={cx(
              'shrink-0 rounded-lg px-2.5 text-xs font-semibold transition',
              inSecond ? 'bg-accent-50 text-accent-700 dark:bg-accent-500/15 dark:text-accent-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
            )}
          >
            {inSecond ? second.code : prefs.currency}
          </button>
        )}
        <Button type="submit" variant="primary" disabled={!preview}>
          Add
        </Button>
      </form>

      <div className="mt-1.5 flex min-h-6 flex-wrap items-center gap-1.5 px-1 text-xs" aria-live="polite">
        {preview ? (
          <>
            <Chip
              className={
                preview.amount < 0
                  ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200'
                  : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
              }
            >
              {formatExpense(preview.amount, previewCur)}
              {preview.amount < 0 && ' in'}
              {previewMain !== null && <span className="font-normal opacity-70"> ≈ {formatExpense(previewMain, prefs.currency)}</span>}
            </Chip>
            {/* The select sits invisibly over the chip so it opens the native picker without iOS zooming in. */}
            <label className="relative inline-flex items-center gap-1 rounded-md bg-slate-100 py-0.5 pr-1.5 pl-0.5 font-medium text-slate-700 focus-within:ring-2 focus-within:ring-accent-500/40 dark:bg-slate-800 dark:text-slate-200">
              <CategoryIcon category={chosen} income={chosen === INCOME} size="sm" />
              {chosen}
              <ChevronDown size={12} className="text-slate-400" />
              <select
                value={chosen}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Category"
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                {options.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <Chip className="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <CalendarDays size={12} /> {relativeDay(preview.date)}
            </Chip>
          </>
        ) : last ? (
          <span className="flex items-center gap-2 text-accent-700 dark:text-accent-400">
            ✓ Added {formatExpense(last.amount, last.currency)} · {last.category}
            <button type="button" onClick={() => void undo()} className="font-semibold underline-offset-2 hover:underline">
              Undo
            </button>
          </span>
        ) : text.trim() ? (
          <span className="text-slate-400 dark:text-slate-500">Add an amount, like “coffee 18”.</span>
        ) : (
          <span className="text-slate-400 dark:text-slate-500">What and how much. Start with + for money in.</span>
        )}
      </div>
    </section>
  )
}
