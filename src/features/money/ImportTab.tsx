import { addDays, format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, FileSpreadsheet, Upload } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, Card, Field, Toggle, cx } from '../../components/ui'
import { DEFAULT_BANK, BANK_KEY, type BankState } from '../../lib/bank'
import { fromKey, toKey } from '../../lib/dates'
import { usePref, type MoneyPrefs } from '../../lib/prefs'
import { ServerGated } from '../profile/ServerNote'
import { ApplePayCard } from './ApplePayCard'
import { BankCard } from './BankCard'
import { monthOf } from './calc'
import {
  dropPreamble,
  guessMapping,
  isRevolut,
  matchTyped,
  parseCsv,
  previewStats,
  readGeneric,
  readRevolut,
  type ColumnMapping,
  type ImportRow,
} from './csv'
import { currencyOptions, formatExpense, formatMoney } from './format'
import { expensesBetween, ignoredIds, importRows, savedIds } from './store'
import { CategoryIcon } from './ui'

/** UTF-8 by default; UTF-16 when the file starts with its byte-order mark. */
async function readText(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  const b = new Uint8Array(buf.slice(0, 2))
  const enc = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8'
  return new TextDecoder(enc).decode(buf)
}

function shortDate(key: string): string {
  return format(fromKey(key), 'd MMM yyyy')
}

interface Loaded {
  name: string
  rows: string[][]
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
      const rows = dropPreamble(parseCsv(await readText(f)))
      if (rows.length < 2) throw new Error('That file has no rows to import.')
      const revolut = isRevolut(rows[0])
      setFile({ name: f.name, rows, revolut })
      setMapping(revolut ? null : guessMapping(rows))
    } catch (e) {
      setFile(null)
      setError(e instanceof Error ? e.message : 'Couldn’t read that file.')
    } finally {
      if (input.current) input.current.value = ''
    }
  }

  const result = useMemo(() => {
    if (!file) return null
    const opts = { categories: prefs.categories, fallbackCurrency: prefs.currency }
    if (file.revolut) return readRevolut(file.rows, { ...opts, includeInternal })
    return mapping ? readGeneric(file.rows, mapping, opts) : null
  }, [file, mapping, includeInternal, prefs.categories, prefs.currency])

  const stats = useMemo(() => (result ? previewStats(result.rows) : null), [result])
  const ids = useMemo(() => result?.rows.map((r) => r.id) ?? [], [result])
  const already = useLiveQuery(() => (ids.length ? savedIds(ids) : new Set<string>()), [ids])
  // Imported before and then deleted: importing never brings these back.
  const deleted = useLiveQuery(async () => {
    const gone = await ignoredIds()
    return new Set(ids.filter((id) => gone.has(id)))
  }, [ids])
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
      setError(e instanceof Error ? e.message : 'Import failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <ApplePayCard onSeeSpending={() => onDone(monthOf(new Date()))} />

      <Card>
        <div className="flex flex-col items-center gap-3 py-3 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <FileSpreadsheet size={22} />
          </span>
          <div>
            <p className="font-medium">{file ? file.name : 'Or import a statement'}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {file
                ? file.revolut
                  ? 'Recognised as a Revolut statement and read automatically.'
                  : 'Pick which columns hold the date, description and amount below.'
                : 'Any bank’s CSV statement works; some are read automatically.'}
            </p>
          </div>
          <input
            ref={input}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            aria-label="Bank statement CSV file"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          <Button variant={file ? 'subtle' : 'primary'} onClick={() => input.current?.click()}>
            <Upload size={16} /> {file ? 'Choose another file' : 'Choose CSV file'}
          </Button>
          {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
          {done && (
            <div className="flex flex-col items-center gap-2">
              <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                <Check size={16} />
                {done.count === 0 ? 'Nothing new to add.' : `Imported ${done.count} ${done.count === 1 ? 'transaction' : 'transactions'}.`}
              </p>
              {done.count > 0 && (
                <Button size="sm" variant="ghost" onClick={() => onDone(done.month)}>
                  See them in Spending
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>

      {file?.revolut && (
        <Card>
          <Row
            title="Include top-ups and transfers"
            hint="Top-ups, currency exchanges and moves between your own pockets aren’t spending, so they’re left out."
          >
            <Toggle checked={includeInternal} onChange={setIncludeInternal} label="Include top-ups, exchanges and pocket transfers" />
          </Row>
        </Card>
      )}

      {file && !file.revolut && mapping && (
        <Card title="Columns">
          <Mapping rows={file.rows} mapping={mapping} onChange={setMapping} mainCurrency={prefs.currency} />
        </Card>
      )}

      {result && stats && (
        <Card title="Preview">
          {stats.count === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No transactions found. Check the columns above.</p>
          ) : (
            <>
              <p className="text-sm">
                <span className="font-semibold">
                  {stats.count} {stats.count === 1 ? 'transaction' : 'transactions'}
                </span>
                {stats.from && stats.to && (
                  <span className="text-slate-500 dark:text-slate-400">
                    {' '}
                    · {stats.from === stats.to ? shortDate(stats.from) : `${shortDate(stats.from)} – ${shortDate(stats.to)}`}
                  </span>
                )}
              </p>
              <ul className="mt-1 space-y-0.5 text-sm text-slate-600 tabular-nums dark:text-slate-300">
                {stats.totals.map((t) => (
                  <li key={t.currency}>
                    {formatMoney(t.spent, t.currency)} spent
                    {t.income > 0 && <span className="text-emerald-700 dark:text-emerald-400"> · {formatMoney(t.income, t.currency)} in</span>}
                  </li>
                ))}
              </ul>
            </>
          )}

          {(already?.size || deleted?.size || result.skipped.length > 0) && (
            <ul className="mt-3 space-y-0.5 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              {!!already?.size && <li>{already.size} already imported (left as they are)</li>}
              {!!deleted?.size && <li>{deleted.size} imported before and deleted (left out)</li>}
              {result.skipped.map((s) => (
                <li key={s.reason}>
                  Skipped {s.count}: {s.reason.toLowerCase()}
                </li>
              ))}
            </ul>
          )}

          {typed.size > 0 && (
            <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              <Row
                title={`Skip ${typed.size} already in Hub`}
                hint="Same amount within a day of something you typed in, or a few days of an Apple Pay tap or the bank link."
              >
                <Toggle checked={skipTyped} onChange={setSkipTyped} label="Skip ones already in Hub" />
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
                    note={already?.has(r.id) ? 'Already imported' : deleted?.has(r.id) ? 'Deleted before' : skipTyped && typed.has(r.id) ? 'Already in Hub' : ''}
                  />
                ))}
              </ul>
              {result.rows.length > 12 && (
                <Button size="sm" variant="ghost" className="mt-1 w-full" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? 'Show fewer' : `Show all ${result.rows.length}`}
                </Button>
              )}
            </>
          )}

          <Button variant="primary" className="mt-4 w-full" disabled={busy || fresh.length === 0} onClick={() => void run()}>
            {fresh.length === 0
              ? 'Nothing new to import'
              : `Import ${fresh.length} ${fresh.length === 1 ? 'transaction' : 'transactions'}`}
          </Button>
          <p className="mt-2 text-center text-xs text-slate-400 dark:text-slate-500">
            Categories are guessed from the description; you can change them in Spending.
          </p>
        </Card>
      )}
      {/* The bank link needs the Hub server; it reaches banks in the UK and Europe (see BankCard). */}
      <ServerGated>
        {bankVisible ? (
          <BankCard result={bankResult} onSeeSpending={() => onDone(monthOf(new Date()))} />
        ) : (
          <button className="w-full text-center text-xs text-slate-500 underline-offset-2 hover:underline dark:text-slate-400" onClick={() => setShowBank(true)}>
            Do you bank in the UK or Europe? Connect your bank so spending comes in by itself.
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
        <span className="block truncate text-sm">{r.description || '—'}</span>
        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
          {shortDate(r.date)} · {r.category}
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
    const label = head || `Column ${i + 1}`
    return { value: i, label: example && example !== head ? `${label} (${example.length > 18 ? `${example.slice(0, 18)}…` : example})` : label }
  })
  const set = (patch: Partial<ColumnMapping>) => onChange({ ...mapping, ...patch })

  const select = (label: string, key: 'date' | 'description' | 'amount' | 'moneyIn' | 'currency', none?: string) => (
    <Field label={label}>
      <select className="field" value={mapping[key]} onChange={(e) => set({ [key]: Number(e.target.value) })}>
        {none !== undefined ? <option value={-1}>{none}</option> : mapping[key] < 0 && <option value={-1}>Choose…</option>}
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
      <Row title="First row is column names">
        <Toggle checked={mapping.hasHeader} onChange={(v) => set({ hasHeader: v })} label="First row is column names" />
      </Row>
      <div className="grid gap-3 sm:grid-cols-2">
        {select('Date', 'date')}
        {select('Description', 'description', 'None')}
        {select(mapping.moneyIn >= 0 ? 'Money out' : 'Amount', 'amount')}
        {select('Money in (if it’s a separate column)', 'moneyIn', 'Same column as the amount')}
        {select('Currency', 'currency', 'None (one currency)')}
        {mapping.currency < 0 && (
          <Field label="Statement currency">
            <select
              className="field"
              value={mapping.fixedCurrency ?? mainCurrency}
              onChange={(e) => set({ fixedCurrency: e.target.value === mainCurrency ? undefined : e.target.value })}
            >
              {[...new Set([mainCurrency, ...currencyOptions(mapping.fixedCurrency)])].map((c) => (
                <option key={c} value={c}>
                  {c}
                  {c === mainCurrency ? ' (main)' : ''}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {mapping.moneyIn < 0 && (
        <Row title="Spending is negative" hint="On most statements money out shows as −12.50. Turn off if spending is positive.">
          <Toggle checked={mapping.spendingNegative} onChange={(v) => set({ spendingNegative: v })} label="Spending is negative" />
        </Row>
      )}
    </div>
  )
}
