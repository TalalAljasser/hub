import { addDays } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, FileSpreadsheet, Upload } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, Card, Field, Toggle, cx } from '../../components/ui'
import { LANG, formatDateFns, t, tn } from '../../i18n'
import { DEFAULT_BANK, BANK_KEY, type BankState } from '../../lib/bank'
import { fromKey, toKey } from '../../lib/dates'
import { usePref, type MoneyPrefs } from '../../lib/prefs'
import { ServerGated } from '../profile/ServerNote'
import { ApplePayCard } from './ApplePayCard'
import { BankCard } from './BankCard'
import { showNote } from './applepay'
import { monthOf } from './calc'
import { categoryLabel } from './categories'
import {
  decodeStatement,
  dropPreamble,
  guessMapping,
  idsIn,
  isDateOrderAmbiguous,
  isRevolut,
  matchTyped,
  oldStatementText,
  parseCsv,
  previewStats,
  readGeneric,
  readRevolut,
  type ColumnMapping,
  type DateOrder,
  type ImportRow,
} from './csv'
import { currencyOptions, formatExpense, formatMoney } from './format'
import { expensesBetween, ignoredIds, importRows, savedIds } from './store'
import { CategoryIcon } from './ui'

function shortDate(key: string): string {
  return formatDateFns(fromKey(key), 'd MMM yyyy')
}

interface Loaded {
  name: string
  rows: string[][]
  /** The rows as an older version of the app read this file, when that differs (see oldStatementText). */
  oldRows: string[][]
  revolut: boolean
}

export function ImportTab({ prefs, onDone, bankResult = null }: { prefs: MoneyPrefs; onDone: (month: string) => void; bankResult?: string | null }) {
  const [file, setFile] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const [includeInternal, setIncludeInternal] = useState(false)
  const [mapping, setMapping] = useState<ColumnMapping | null>(null)
  const [skipTyped, setSkipTyped] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ count: number; month: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [bank] = usePref<BankState>(BANK_KEY, DEFAULT_BANK)
  const [showBank, setShowBank] = useState(false)
  const bankVisible = showBank || !!bankResult || bank.connected || !!bank.expired

  async function pick(f: File | undefined) {
    if (!f) return
    setError('')
    setDone(null)
    setShowAll(false)
    try {
      const buf = await f.arrayBuffer()
      const rows = dropPreamble(parseCsv(decodeStatement(buf, LANG === 'ar')))
      const old = oldStatementText(buf)
      if (rows.length < 2) throw new Error(t('That file has no rows to import.'))
      const revolut = isRevolut(rows[0])
      setFile({ name: f.name, rows, oldRows: old ? dropPreamble(parseCsv(old)) : [], revolut })
      setMapping(revolut ? null : guessMapping(rows))
    } catch (e) {
      setFile(null)
      setError(e instanceof Error ? e.message : t('Couldn’t read that file.'))
    } finally {
      if (input.current) input.current.value = ''
    }
  }

  const [result, oldResult] = useMemo(() => {
    const opts = { categories: prefs.categories, fallbackCurrency: prefs.currency }
    const read = (rows: string[][] = []) => {
      if (!rows.length) return null
      if (file?.revolut) return readRevolut(rows, { ...opts, includeInternal })
      return mapping ? readGeneric(rows, mapping, opts) : null
    }
    return [read(file?.rows), read(file?.oldRows)]
  }, [file, mapping, includeInternal, prefs.categories, prefs.currency])

  const stats = useMemo(() => (result ? previewStats(result.rows) : null), [result])
  const [rows, oldRows] = useMemo(() => [result?.rows ?? [], oldResult?.rows ?? []], [result, oldResult])
  const already = useLiveQuery(async () => idsIn(rows, oldRows, await savedIds([...rows, ...oldRows].map((r) => r.id))), [rows, oldRows])
  // Imported before and then deleted: importing never brings these back.
  const deleted = useLiveQuery(async () => idsIn(rows, oldRows, await ignoredIds()), [rows, oldRows])
  // Expenses around the statement's dates (3 days either side, for Apple Pay taps a statement dates later).
  const nearby = useLiveQuery(
    () => (stats?.from && stats.to ? expensesBetween(toKey(addDays(fromKey(stats.from), -3)), toKey(addDays(fromKey(stats.to), 3))) : []),
    [stats?.from, stats?.to],
  )
  const typed = useMemo(
    () => (result && nearby ? matchTyped(result.rows.filter((r) => !already?.has(r.id) && !deleted?.has(r.id)), nearby) : new Set<string>()),
    [result, nearby, already, deleted],
  )

  const fresh = (result?.rows ?? []).filter((r) => !already?.has(r.id) && !deleted?.has(r.id) && !(skipTyped && typed.has(r.id)))

  async function run() {
    if (!fresh.length) return
    setBusy(true)
    try {
      const count = await importRows(fresh)
      const latest = fresh.reduce((m, r) => (r.date > m ? r.date : m), fresh[0].date)
      setDone({ count, month: monthOf(fromKey(latest)) })
      setFile(null)
      setMapping(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Import failed.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <ApplePayCard onSeeSpending={() => onDone(monthOf(new Date()))} />

      <Card>
        <div className="flex flex-col items-center gap-3 py-3 text-center">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <FileSpreadsheet size={22} />
          </span>
          <div>
            <p className="font-medium">{file ? file.name : t('Or import a statement')}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {file
                ? file.revolut
                  ? t('Recognised as a Revolut statement and read automatically.')
                  : t('Pick which columns hold the date, description and amount below.')
                : t('Any bank’s CSV statement works; some are read automatically.')}
            </p>
          </div>
          <input
            ref={input}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            aria-label={t('Bank statement CSV file')}
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          <Button variant={file ? 'subtle' : 'primary'} onClick={() => input.current?.click()}>
            <Upload size={16} /> {file ? t('Choose another file') : t('Choose CSV file')}
          </Button>
          {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
          {done && (
            <div className="flex flex-col items-center gap-2">
              <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                <Check size={16} />
                {done.count === 0 ? t('Nothing new to add.') : tn(done.count, 'Imported {n} transaction.', 'Imported {n} transactions.')}
              </p>
              {done.count > 0 && (
                <Button size="sm" variant="ghost" onClick={() => onDone(done.month)}>
                  {t('See them in Spending')}
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>

      {file?.revolut && (
        <Card>
          <Row
            title={t('Include top-ups and transfers')}
            hint={t('Top-ups, currency exchanges and moves between your own pockets aren’t spending, so they’re left out.')}
          >
            <Toggle checked={includeInternal} onChange={setIncludeInternal} label={t('Include top-ups, exchanges and pocket transfers')} />
          </Row>
        </Card>
      )}

      {file && !file.revolut && mapping && (
        <Card title={t('Columns')}>
          <Mapping rows={file.rows} mapping={mapping} onChange={setMapping} mainCurrency={prefs.currency} />
        </Card>
      )}

      {result && stats && (
        <Card title={t('Preview')}>
          {stats.count === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('No transactions found. Check the columns above.')}</p>
          ) : (
            <>
              <p className="text-sm">
                <span className="font-semibold">{tn(stats.count, '{n} transaction', '{n} transactions')}</span>
                {stats.from && stats.to && (
                  <span className="text-slate-500 dark:text-slate-400">
                    {' '}
                    · {stats.from === stats.to ? shortDate(stats.from) : t('{from} – {to}', { from: shortDate(stats.from), to: shortDate(stats.to) })}
                  </span>
                )}
              </p>
              <ul className="mt-1 space-y-0.5 text-sm text-slate-600 tabular-nums dark:text-slate-300">
                {stats.totals.map((x) => (
                  <li key={x.currency}>
                    {t('{amount} spent', { amount: formatMoney(x.spent, x.currency) })}
                    {x.income > 0 && <span className="text-emerald-700 dark:text-emerald-400"> · {t('{amount} in', { amount: formatMoney(x.income, x.currency) })}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}

          {(already?.size || deleted?.size || result.skipped.length > 0) && (
            <ul className="mt-3 space-y-0.5 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {!!already?.size && <li>{t('{count} already imported (left as they are)', { count: already.size })}</li>}
              {!!deleted?.size && <li>{t('{count} imported before and deleted (left out)', { count: deleted.size })}</li>}
              {result.skipped.map((s) => (
                <li key={s.reason}>{t('Skipped {count}: {reason}', { count: s.count, reason: t(s.reason).toLowerCase() })}</li>
              ))}
            </ul>
          )}

          {typed.size > 0 && (
            <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <Row
                title={t('Skip {count} already in Hub', { count: typed.size })}
                hint={t('Same amount within a day of something you typed in, or a few days of an Apple Pay tap or the bank link.')}
              >
                <Toggle checked={skipTyped} onChange={setSkipTyped} label={t('Skip ones already in Hub')} />
              </Row>
            </div>
          )}

          {result.rows.length > 0 && (
            <>
              <ul className="-mx-2 mt-3 border-t border-slate-100 pt-2 dark:border-slate-800">
                {(showAll ? result.rows : result.rows.slice(0, 12)).map((r) => (
                  <PreviewRow
                    key={r.id}
                    r={r}
                    note={already?.has(r.id) ? t('Already imported') : deleted?.has(r.id) ? t('Deleted before') : skipTyped && typed.has(r.id) ? t('Already in Hub') : ''}
                  />
                ))}
              </ul>
              {result.rows.length > 12 && (
                <Button size="sm" variant="ghost" className="mt-1 w-full" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? t('Show fewer') : t('Show all {count}', { count: result.rows.length })}
                </Button>
              )}
            </>
          )}

          <Button variant="primary" className="mt-4 w-full" disabled={busy || fresh.length === 0} onClick={() => void run()}>
            {fresh.length === 0 ? t('Nothing new to import') : tn(fresh.length, 'Import {n} transaction', 'Import {n} transactions')}
          </Button>
          <p className="mt-2 text-center text-xs text-slate-400 dark:text-slate-500">
            {t('Categories are guessed from the description; you can change them in Spending.')}
          </p>
        </Card>
      )}
      {/* The bank link needs the Hub server; it reaches banks in the UK and Europe (see BankCard). */}
      <ServerGated>
        {bankVisible ? (
          <BankCard result={bankResult} onSeeSpending={() => onDone(monthOf(new Date()))} />
        ) : (
          <button className="w-full text-center text-xs text-slate-500 underline-offset-2 hover:underline dark:text-slate-400" onClick={() => setShowBank(true)}>
            {t('Do you bank in the UK or Europe? Connect your bank so spending comes in by itself.')}
          </button>
        )}
      </ServerGated>
    </div>
  )
}

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {hint && <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

function PreviewRow({ r, note }: { r: ImportRow; note: string }) {
  return (
    <li className={cx('flex items-center gap-3 px-2 py-1.5', note && 'opacity-50')}>
      <CategoryIcon category={r.category} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{showNote(r.description) || '—'}</span>
        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
          {shortDate(r.date)} · {categoryLabel(r.category)}
          {note && ` · ${note}`}
        </span>
      </span>
      <span className={cx('shrink-0 text-sm tabular-nums', r.amount < 0 && 'text-emerald-700 dark:text-emerald-400')}>
        {formatExpense(r.amount, r.currency)}
      </span>
    </li>
  )
}

function Mapping({
  rows,
  mapping,
  onChange,
  mainCurrency,
}: {
  rows: string[][]
  mapping: ColumnMapping
  onChange: (m: ColumnMapping) => void
  mainCurrency: string
}) {
  const width = Math.max(...rows.slice(0, 20).map((r) => r.length))
  const first = rows[0] ?? []
  const sample = rows[mapping.hasHeader ? 1 : 0] ?? []
  const columns = Array.from({ length: width }, (_, i) => {
    const head = mapping.hasHeader ? first[i]?.trim() : ''
    const example = (sample[i] ?? '').trim()
    const label = head || t('Column {n}', { n: i + 1 })
    return { value: i, label: example && example !== head ? `${label} (${example.length > 18 ? `${example.slice(0, 18)}…` : example})` : label }
  })
  const set = (patch: Partial<ColumnMapping>) => onChange({ ...mapping, ...patch })
  const askOrder = mapping.date >= 0 && isDateOrderAmbiguous(rows.slice(mapping.hasHeader ? 1 : 0).map((r) => r[mapping.date] ?? ''))

  const select = (label: string, key: 'date' | 'description' | 'amount' | 'moneyIn' | 'currency', none?: string) => (
    <Field label={label}>
      <select className="field" value={mapping[key]} onChange={(e) => set({ [key]: Number(e.target.value) })}>
        {none !== undefined ? <option value={-1}>{none}</option> : mapping[key] < 0 && <option value={-1}>{t('Choose…')}</option>}
        {columns.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </Field>
  )

  return (
    <div className="space-y-3">
      <Row title={t('First row is column names')}>
        <Toggle checked={mapping.hasHeader} onChange={(v) => set({ hasHeader: v })} label={t('First row is column names')} />
      </Row>
      <div className="grid gap-3 sm:grid-cols-2">
        {select(t('Date'), 'date')}
        {select(t('Description'), 'description', t('None'))}
        {select(mapping.moneyIn >= 0 ? t('Money out') : t('Amount'), 'amount')}
        {select(t('Money in (if it’s a separate column)'), 'moneyIn', t('Same column as the amount'))}
        {select(t('Currency'), 'currency', t('None (one currency)'))}
        {askOrder && (
          <Field label={t('Date order')}>
            <select className="field" value={mapping.dateOrder ?? 'dmy'} onChange={(e) => set({ dateOrder: e.target.value as DateOrder })}>
              <option value="dmy">{t('Day first (31/12/2026)')}</option>
              <option value="mdy">{t('Month first (12/31/2026)')}</option>
            </select>
          </Field>
        )}
        {mapping.currency < 0 && (
          <Field label={t('Statement currency')}>
            <select
              className="field"
              value={mapping.fixedCurrency ?? mainCurrency}
              onChange={(e) => set({ fixedCurrency: e.target.value === mainCurrency ? undefined : e.target.value })}
            >
              {[...new Set([mainCurrency, ...currencyOptions(mapping.fixedCurrency)])].map((c) => (
                <option key={c} value={c}>
                  {c === mainCurrency ? t('{code} (main)', { code: c }) : c}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {mapping.moneyIn < 0 && (
        <Row title={t('Spending is negative')} hint={t('On most statements money out shows as −12.50. Turn off if spending is positive.')}>
          <Toggle checked={mapping.spendingNegative} onChange={(v) => set({ spendingNegative: v })} label={t('Spending is negative')} />
        </Row>
      )}
    </div>
  )
}
