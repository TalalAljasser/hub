import { privateId } from '../../lib/privateId'
import type { Expense } from '../../types'
import { msg } from '../../i18n'
import { currencyOf } from './applepay'
import { guessCategory } from './categories'
import { isCurrencyCode, round } from './format'
import { normalizeDigits } from './parse'

/* ---------- File ---------- */

/**
 * A statement file as text: UTF-16 by its byte-order mark, else UTF-8. Banks that
 * save the old Windows way get the Arabic code page when the bytes look it (Arabic
 * words are runs of high bytes; accents come singly; surer when the app is Arabic), else the Western one.
 */
export function decodeStatement(buf: ArrayBuffer, arabic: boolean): string {
  const b = new Uint8Array(buf)
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b)
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b)
  } catch {
    let run = 0
    const looksArabic = b.some((x) => (run = x >= 0xc0 ? run + 1 : 0) >= (arabic ? 2 : 3))
    return new TextDecoder(looksArabic ? 'windows-1256' : 'windows-1252').decode(b)
  }
}

/**
 * The file as it was read before other encodings were understood ("Caf\ufffd"), when that
 * differs: rows imported then have ids made from this text.
 */
export function oldStatementText(buf: ArrayBuffer): string | null {
  const text = new TextDecoder().decode(buf)
  return text.includes('\ufffd') ? text : null
}

/** `rows`' ids among `found`, which may hold them under the ids in `old` (the same rows, read the old way). */
export function idsIn(rows: ImportRow[], old: ImportRow[], found: Set<string>): Set<string> {
  const same = old.length === rows.length
  return new Set(rows.filter((r, i) => found.has(r.id) || (same && found.has(old[i].id))).map((r) => r.id))
}

/* ---------- CSV ---------- */

/**
 * Comma, semicolon or tab: the one that splits the most of the first lines the same
 * way (outside quotes), so a title line above the table doesn't decide.
 */
function detectDelimiter(text: string): string {
  // In order of preference on a tie: a comma may just be a decimal comma.
  const seps = [';', '\t', ',']
  const none = (): Record<string, number> => ({ ';': 0, '\t': 0, ',': 0 })
  const lines: Record<string, number>[] = []
  let counts = none()
  const endLine = () => {
    if (seps.some((s) => counts[s] > 0)) lines.push(counts)
    counts = none()
  }
  let quoted = false
  let cellStart = true
  for (let i = 0; i < text.length && lines.length < 30; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') i++
        else quoted = false
      }
      continue
    }
    const newline = ch === '\n' || ch === '\r'
    if (newline) endLine()
    else if (ch === '"' && cellStart) quoted = true
    else if (ch in counts) counts[ch]++
    cellStart = newline || ch in counts || (cellStart && ch === ' ')
  }
  endLine()
  let best = { sep: ',', same: 0, each: 0 }
  for (const sep of seps) {
    const tally = new Map<number, number>()
    for (const line of lines) if (line[sep]) tally.set(line[sep], (tally.get(line[sep]) ?? 0) + 1)
    for (const [each, same] of tally) if (same > best.same || (same === best.same && each > best.each)) best = { sep, same, each }
  }
  return best.sep
}

/**
 * Splits CSV text into rows of cells. Handles quoted fields with commas,
 * doubled quotes ("") and line breaks inside quotes, CRLF, a BOM, and
 * semicolon- or tab-separated files. Blank lines are dropped.
 */
export function parseCsv(input: string, delimiter?: string): string[][] {
  const text = input.replace(/^﻿/, '')
  const sep = delimiter ?? detectDelimiter(text)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let i = 0
  const endRow = () => {
    row.push(cell)
    if (row.some((c) => c.trim() !== '')) rows.push(row)
    row = []
    cell = ''
  }
  while (i < text.length) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 2
          continue
        }
        quoted = false
      } else cell += ch
      i++
      continue
    }
    if (ch === '"' && cell.trim() === '') {
      quoted = true
      cell = ''
    } else if (ch === sep) {
      row.push(cell)
      cell = ''
    } else if (ch === '\r' || ch === '\n') {
      endRow()
      if (ch === '\r' && text[i + 1] === '\n') i++
    } else cell += ch
    i++
  }
  if (cell !== '' || row.length > 0) endRow()
  return rows.map((r) => r.map((c) => c.trim()))
}

/* ---------- Values ---------- */

/**
 * A money amount from a bank statement: "-12.50", "1,250.50", "1.250,50",
 * "(12.50)", "12.50-", "SAR 1,200", "€3,99". NaN when there's no number.
 */
export function parseAmount(raw: string): number {
  let s = normalizeDigits(raw).trim()
  if (!s) return NaN
  let negative = false
  if (/^\(.*\)$/.test(s)) {
    negative = true
    s = s.slice(1, -1)
  }
  if (/-\s*$/.test(s) && !/^-/.test(s)) {
    negative = true
    s = s.replace(/-\s*$/, '')
  }
  if (/^[^\d]*[-−]/.test(s)) negative = !negative
  s = s.replace(/[^\d.,]/g, '')
  if (!/\d/.test(s)) return NaN
  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  if (lastDot >= 0 && lastComma >= 0) {
    // Whichever comes last is the decimal point.
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  } else if (lastComma >= 0) {
    // "1,250" / "1,250,000" are thousands; "3,99" and "0,500" are a decimal comma.
    s = /^[1-9]\d{0,2}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(/,(?=[^,]*$)/, '.').replace(/,/g, '')
  } else if ((s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, '') // "1.250.000"
  }
  const n = Number(s)
  return Number.isFinite(n) ? (negative ? -n : n) : NaN
}

/** Currencies people write as a word or a local short form. */
const CURRENCY_WORD = /^(?:ريال|ريالات|درهم|دراهم|دينار|دنانير|جنيه|جنيهات|دولار|دولارات|يورو|riyals?|dirhams?|dhs?|dinars?|dollars?|pounds?|euros?|qr|kd|bd|rs)\.?$/i

/**
 * An amount typed into a field: "1,250.50", "£5", "40 SAR". NaN for anything else
 * ("10k", "12+5"), which parseAmount (made for bank cells) would read as another number.
 */
export function parseTyped(raw: string): number {
  const s = normalizeDigits(raw).replace(/[\u061c\u200e\u200f]/g, '').trim()
  const m = /^(.*?)([.,]?\d[\d.,'’\s]*)(.*)$/.exec(s)
  if (!m) return NaN
  const [, before, num, after] = m
  // Around the number: only signs and one currency.
  const currencyOnly = (x: string) => {
    const word = x.replace(/^[\s+\-−]+|[\s+\-−]+$/g, '')
    return !word || CURRENCY_WORD.test(word) || (word.length <= 4 && !/[\s\d]/.test(word) && !!currencyOfAmount(word))
  }
  if (!currencyOnly(before) || !currencyOnly(after) || after.includes('+')) return NaN
  return parseAmount(`${before.replace(/[^\-−]/g, '')}${num.trim()}${/[-−]/.test(after) ? '-' : ''}`)
}

export type DateOrder = 'dmy' | 'mdy'

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function key(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1970 || y > 2200) return null
  const dt = new Date(y, m - 1, d)
  if (dt.getMonth() !== m - 1) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/**
 * A statement date to 'yyyy-MM-dd': 2026-12-06, 2026-12-06 10:23:45,
 * 2026-12-06T10:23:45Z, 06/12/2026, 06.12.2026, 6 Dec 2026, Dec 6, 2026.
 * Slashed dates are day-first unless `order` says month-first.
 */
export function parseDate(raw: string, order: DateOrder = 'dmy'): string | null {
  const s = normalizeDigits(raw).trim()
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/.exec(s)
  if (m) return key(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:$|\s)/.exec(s)
  if (m) return order === 'mdy' ? key(+m[3], +m[1], +m[2]) : key(+m[3], +m[2], +m[1])
  m = /^(\d{1,2})[\s-]+([a-z]{3})[a-z]*\.?[\s-]+(\d{2,4})/i.exec(s)
  if (m && MONTHS.includes(m[2].toLowerCase())) return key(+m[3], MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1])
  m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(s)
  if (m && MONTHS.includes(m[1].toLowerCase())) return key(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2])
  return null
}

/** Month-first when some slashed date only makes sense that way (12/31/2026). */
export function detectDateOrder(values: string[]): DateOrder {
  let dmy = false
  let mdy = false
  for (const v of values) {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(normalizeDigits(v).trim())
    if (!m) continue
    if (+m[1] > 12) dmy = true
    if (+m[2] > 12) mdy = true
  }
  return mdy && !dmy ? 'mdy' : 'dmy'
}

/** Slashed dates that read either way (no part over 12), so only the person can say which. */
export function isDateOrderAmbiguous(values: string[]): boolean {
  let slashed = false
  for (const v of values) {
    const m = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(normalizeDigits(v).trim())
    if (!m) continue
    if (+m[1] > 12 || +m[2] > 12) return false
    slashed = true
  }
  return slashed
}

/* ---------- Rows ---------- */

export interface ImportRow {
  /** Deterministic: the same transaction always gets the same id. */
  id: string
  date: string
  /** As stored: positive = spent, negative = money in */
  amount: number
  currency: string
  description: string
  category: string
}

export interface ImportResult {
  rows: ImportRow[]
  /** Why rows were left out, e.g. [{ reason: 'Not completed', count: 2 }] */
  skipped: { reason: string; count: number }[]
}

/** 53-bit string hash (cyrb53). */
function hash(str: string, seed: number): string {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/** A stable id-safe hash of any text (about 21 characters). */
export function stableHash(str: string): string {
  return `${hash(str, 0)}${hash(str, 1)}`
}

/**
 * '#imp-' + a hash of date|amount|description|currency, so importing the same
 * statement again finds the rows it already has. `n` tells apart identical
 * transactions on the same day (two coffees at the same price).
 */
export function importId(date: string, amount: number, description: string, currency: string, n = 0): string {
  const base = `${date}|${amount.toFixed(3)}|${description.trim().replace(/\s+/g, ' ').toLowerCase()}|${currency.toUpperCase()}`
  const s = n > 0 ? `${base}|${n}` : base
  // Private (lib/privateId.ts): anyone importing the same coffee on the same day would make the same id.
  return privateId(`imp-${hash(s, 0)}${hash(s, 1)}`)
}

type Draft = Omit<ImportRow, 'id'>

function withIds(drafts: Draft[]): ImportRow[] {
  const seen = new Map<string, number>()
  return drafts.map((d) => {
    const k = `${d.date}|${d.amount.toFixed(3)}|${d.description.trim().replace(/\s+/g, ' ').toLowerCase()}|${d.currency}`
    const n = seen.get(k) ?? 0
    seen.set(k, n + 1)
    return { ...d, id: importId(d.date, d.amount, d.description, d.currency, n) }
  })
}

class Skips {
  private m = new Map<string, number>()
  add(reason: string) {
    this.m.set(reason, (this.m.get(reason) ?? 0) + 1)
  }
  list() {
    return [...this.m.entries()].map(([reason, count]) => ({ reason, count }))
  }
}

/* ---------- Revolut ---------- */

const REVOLUT_COLUMNS = ['type', 'started date', 'description', 'amount', 'currency', 'state']

function headerIndex(header: string[]): (name: string) => number {
  const lower = header.map((h) => h.trim().toLowerCase())
  return (name) => lower.indexOf(name)
}

/** Revolut's CSV: Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance */
export function isRevolut(header: string[] | undefined): boolean {
  if (!header) return false
  const col = headerIndex(header)
  return REVOLUT_COLUMNS.every((c) => col(c) >= 0)
}

/** Top-ups, currency exchanges and moves between your own pockets/savings. */
export function isInternalRevolut(type: string, product: string, description: string): boolean {
  const t = type.trim().toUpperCase()
  if (t === 'TOPUP' || t === 'EXCHANGE') return true
  // Worded as a move, so a shop with "Pocket" in its name still counts as spending.
  if (/^(to|from)\s+(pocket|savings|vault)\b|^(to|from)\s.*\b(pocket|vault)$|^(pocket|vault)\s+(withdrawal|deposit|transfer|top)/i.test(description.trim())) return true
  const p = product.trim().toLowerCase()
  return p === 'savings' || p === 'deposit'
}

/** Why rows were skipped (shown with t()). */
export const SKIP_NOT_COMPLETED = msg('Pending, declined or reverted')
export const SKIP_INTERNAL = msg('Top-ups, exchanges and moves between your pockets')
export const SKIP_UNREADABLE = msg('No readable date or amount')

/**
 * Revolut rows: date = Completed Date (or Started Date), note = Description,
 * spending is shown negative there and positive in Hub, and fees count as
 * spending. Rows not COMPLETED are skipped; top-ups/exchanges/pocket moves too
 * unless `includeInternal`.
 */
export function readRevolut(
  rows: string[][],
  opts: { includeInternal: boolean; categories: string[]; fallbackCurrency: string },
): ImportResult {
  const col = headerIndex(rows[0] ?? [])
  const c = {
    type: col('type'),
    product: col('product'),
    started: col('started date'),
    completed: col('completed date'),
    description: col('description'),
    amount: col('amount'),
    fee: col('fee'),
    currency: col('currency'),
    state: col('state'),
  }
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const skips = new Skips()
  const drafts: Draft[] = []
  for (const r of rows.slice(1)) {
    const state = get(r, c.state).toUpperCase()
    if (state && state !== 'COMPLETED') {
      skips.add(SKIP_NOT_COMPLETED)
      continue
    }
    const description = get(r, c.description)
    if (!opts.includeInternal && isInternalRevolut(get(r, c.type), get(r, c.product), description)) {
      skips.add(SKIP_INTERNAL)
      continue
    }
    const date = parseDate(get(r, c.completed)) ?? parseDate(get(r, c.started))
    const amount = parseAmount(get(r, c.amount))
    const fee = parseAmount(get(r, c.fee))
    if (!date || !Number.isFinite(amount)) {
      skips.add(SKIP_UNREADABLE)
      continue
    }
    // Spending is negative in Revolut; Hub stores it positive. A fee always costs.
    const value = round(-amount + (Number.isFinite(fee) ? Math.abs(fee) : 0))
    if (value === 0) continue
    const cur = get(r, c.currency).toUpperCase()
    drafts.push({
      date,
      amount: value,
      currency: /^[A-Z]{3}$/.test(cur) ? cur : opts.fallbackCurrency,
      description,
      category: guessCategory(description, opts.categories),
    })
  }
  return { rows: withIds(drafts), skipped: skips.list() }
}

/* ---------- Any other bank ---------- */

export interface ColumnMapping {
  /** First row holds column names */
  hasHeader: boolean
  date: number
  description: number
  /** The amount column, or the money-out column when `moneyIn` is set */
  amount: number
  /** A separate money-in (credit) column, or -1 */
  moneyIn: number
  /** A currency column, or -1 to use the main currency */
  currency: number
  /** With no currency column: what the statement is in (seen as £/€/$ in the amounts, or picked); else the main currency */
  fixedCurrency?: string
  /** In the amount column, spending is negative (e.g. -12.50) */
  spendingNegative: boolean
  /** Picked by hand when the dates read either way; day-first otherwise */
  dateOrder?: DateOrder
}

/** The currency an amount is written in ("£2.80", "GBP 12.50", "12,50 €", "C$4"), if it shows one. */
export function currencyOfAmount(raw: string): string | undefined {
  const code = /(?:^|[^A-Z])([A-Z]{3})(?:$|[^A-Z])/.exec(raw.toUpperCase())?.[1]
  if (code && isCurrencyCode(code)) return code
  // Otherwise its sign, read as Apple Pay amounts are (codes it doesn't know are left out first).
  return currencyOf(raw.replace(/[A-Za-z]{3,}/g, ' '), '') || undefined
}

/** Columns some banks put before the table (account name, balance…): far narrower than the rows after them. */
export function dropPreamble(rows: string[][]): string[][] {
  // Width up to the last filled cell, so a trailing empty cell doesn't count.
  const width = (r: string[]) => {
    let n = r.length
    while (n > 0 && !r[n - 1].trim()) n--
    return n
  }
  const seen = new Map<number, number>()
  for (const r of rows.slice(0, 40)) seen.set(width(r), (seen.get(width(r)) ?? 0) + 1)
  // The table's width: the most common one (the wider on a tie).
  const table = [...seen.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0
  const start = rows.findIndex((r) => width(r) * 2 > table)
  return start > 0 ? rows.slice(start) : rows
}

/** Description columns, best first ("Transaction Type" or "Transaction ID" only as a last resort). */
const DESCRIPTION: RegExp[] = [
  /description|details|narrative|particulars|وصف|البيان|تفاصيل/i,
  /merchant|payee|counter\s*party|memo|^name$/i,
  /reference|transaction|name/i,
]
const NOT_DESCRIPTION = /\b(id|type|code|number|no|date|balance|account)\b/i

const FIND: Record<'date' | 'amount' | 'debit' | 'credit' | 'currency', RegExp> = {
  date: /date|تاريخ/i,
  amount: /amount|value|مبلغ|المبلغ/i,
  debit: /debit|withdraw|money out|paid out|مدين|سحب/i,
  credit: /credit|deposit|money in|paid in|دائن|إيداع|ايداع/i,
  currency: /currency|ccy|عملة|العملة/i,
}

/** "500.00CR" (money in) or "12.50 DR" (spent); not the end of a code like "SCR". */
const CR_DR = /\s*(?<![a-z])(cr|dr)\.?$/i

/** A best guess at which column is which, from the header names and values. */
export function guessMapping(rows: string[][]): ColumnMapping {
  const first = rows[0] ?? []
  const hasHeader = !first.some((c) => parseDate(c) !== null || (c !== '' && Number.isFinite(parseAmount(c)) && /^[\d\s.,()+-]+$/.test(c)))
  const names = hasHeader ? first : first.map(() => '')
  const find = (re: RegExp, not: number[] = []) => names.findIndex((n, i) => re.test(n) && !not.includes(i))
  const data = hasHeader ? rows.slice(1) : rows
  const sample = data.slice(0, 30)

  let date = find(FIND.date)
  if (date < 0) date = first.findIndex((_, i) => sample.length > 0 && sample.every((r) => parseDate(r[i] ?? '') !== null))
  // "Value Date" is a date, never the amount.
  const dates = names.flatMap((n, i) => (/\bdate\b|تاريخ/i.test(n) ? [i] : []))
  let debit = find(FIND.debit, dates)
  let credit = find(FIND.credit, dates)
  let amount = find(/amount|مبلغ/i, [...dates, debit, credit])
  if (amount < 0) amount = find(FIND.amount, [...dates, debit, credit])
  // One "Debit/Credit" column says which way the money went; it isn't two amounts.
  if (debit >= 0 && debit === credit) {
    if (amount < 0) amount = debit
    debit = credit = -1
  }
  let moneyIn = -1
  if (debit >= 0 && credit >= 0) {
    amount = debit
    moneyIn = credit
  } else if (amount < 0) {
    amount = debit >= 0 ? debit : credit
  }
  if (amount < 0) {
    // The last column that's numbers all the way down (often before a balance column).
    const numeric = first
      .map((_, i) => i)
      .filter((i) => i !== date && sample.length > 0 && sample.every((r) => Number.isFinite(parseAmount(r[i] ?? ''))))
    amount = numeric[0] ?? -1
  }
  let description = -1
  for (const re of DESCRIPTION) {
    // Lloyds' and Nationwide's "Transaction Type" or Monzo's "Transaction ID" aren't the description.
    description = names.findIndex((n, i) => re.test(n) && (re === DESCRIPTION[0] || !NOT_DESCRIPTION.test(n)) && ![date, amount, moneyIn].includes(i))
    if (description >= 0) break
  }
  if (description < 0) {
    // The column with the longest text on average.
    let best = -1
    let bestLen = 0
    first.forEach((_, i) => {
      if (i === date || i === amount || i === moneyIn) return
      const len = sample.reduce((n, r) => n + (r[i] ?? '').length, 0)
      if (len > bestLen) {
        best = i
        bestLen = len
      }
    })
    description = best
  }
  const currency = find(FIND.currency)
  // No currency column: amounts like "£2.80" still say what the statement is in.
  const fixedCurrency =
    currency < 0
      ? sample.map((r) => currencyOfAmount(r[amount] ?? '') ?? (moneyIn >= 0 ? currencyOfAmount(r[moneyIn] ?? '') : undefined)).find(Boolean)
      : undefined
  // If most amounts are negative, spending is probably shown negative.
  const values = amount >= 0 ? sample.map((r) => r[amount] ?? '').filter((c) => !CR_DR.test(c.trim())).map(parseAmount).filter(Number.isFinite) : []
  const negatives = values.filter((v) => v < 0).length
  const spendingNegative = moneyIn >= 0 ? false : values.length === 0 || negatives >= values.length / 2
  return { hasHeader, date, description, amount, moneyIn, currency, ...(fixedCurrency ? { fixedCurrency } : {}), spendingNegative }
}

/** Rows from any bank's CSV, read with a column mapping the user can adjust. */
export function readGeneric(
  rows: string[][],
  map: ColumnMapping,
  opts: { categories: string[]; fallbackCurrency: string },
): ImportResult {
  const data = map.hasHeader ? rows.slice(1) : rows
  if (map.date < 0 || map.amount < 0) {
    return { rows: [], skipped: data.length ? [{ reason: SKIP_UNREADABLE, count: data.length }] : [] }
  }
  const skips = new Skips()
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const dates = data.map((r) => get(r, map.date))
  // A picked order only counts while the file can't decide (the date column may have changed since).
  const order = (isDateOrderAmbiguous(dates) && map.dateOrder) || detectDateOrder(dates)
  const drafts: Draft[] = []
  for (const r of data) {
    const date = parseDate(get(r, map.date), order)
    let value: number
    if (map.moneyIn >= 0) {
      const out = parseAmount(get(r, map.amount))
      const inn = parseAmount(get(r, map.moneyIn))
      value = !Number.isFinite(out) && !Number.isFinite(inn) ? NaN : (Number.isFinite(out) ? Math.abs(out) : 0) - (Number.isFinite(inn) ? Math.abs(inn) : 0)
    } else {
      const cell = get(r, map.amount)
      const mark = CR_DR.exec(cell)?.[1].toLowerCase()
      const v = parseAmount(cell.replace(CR_DR, ''))
      // The bank's own CR/DR says which way it went, whatever the sign setting.
      value = mark ? (mark === 'cr' ? -Math.abs(v) : Math.abs(v)) : map.spendingNegative ? -v : v
    }
    if (!date || !Number.isFinite(value)) {
      skips.add(SKIP_UNREADABLE)
      continue
    }
    value = round(value)
    if (value === 0) continue
    const description = get(r, map.description)
    const cur = get(r, map.currency).toUpperCase()
    drafts.push({
      date,
      amount: value,
      currency: /^[A-Z]{3}$/.test(cur) ? cur : (map.fixedCurrency ?? opts.fallbackCurrency),
      description,
      category: guessCategory(description, opts.categories),
    })
  }
  return { rows: withIds(drafts), skipped: skips.list() }
}

/* ---------- Preview ---------- */

export interface PreviewStats {
  count: number
  from?: string
  to?: string
  /** Per currency, biggest first */
  totals: { currency: string; spent: number; income: number }[]
}

export function previewStats(rows: ImportRow[]): PreviewStats {
  const totals = new Map<string, { currency: string; spent: number; income: number }>()
  let from: string | undefined
  let to: string | undefined
  for (const r of rows) {
    if (!from || r.date < from) from = r.date
    if (!to || r.date > to) to = r.date
    const t = totals.get(r.currency) ?? { currency: r.currency, spent: 0, income: 0 }
    if (r.amount > 0) t.spent += r.amount
    else t.income -= r.amount
    totals.set(r.currency, t)
  }
  return {
    count: rows.length,
    from,
    to,
    totals: [...totals.values()]
      .map((t) => ({ ...t, spent: round(t.spent), income: round(t.income) }))
      .sort((a, b) => b.spent - a.spent),
  }
}

export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86_400_000
}

/**
 * Import rows that look like something already in Hub from elsewhere: same
 * currency and amount, within a day of something typed in by hand, or within
 * 3 days of an Apple Pay tap or a bank-link transaction (a statement dates a
 * card payment when it settles, often days after the tap). Rows go oldest first and
 * take the one that stops being reachable soonest, so a later row isn't left without
 * a match; each expense matches one row at most.
 */
export function matchTyped(rows: ImportRow[], existing: Expense[]): Set<string> {
  // Typed in by hand, logged from an Apple Pay tap, or added by the bank link.
  const typed = existing.filter((e) => e.source === 'manual' || e.id.startsWith('pay-') || e.id.startsWith('bank-'))
  const used = new Set<string>()
  const matched = new Set<string>()
  for (const r of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    let hit: Expense | undefined
    let ends = Infinity
    let best = Infinity
    for (const e of typed) {
      if (used.has(e.id) || e.currency !== r.currency || Math.abs(e.amount - r.amount) >= 0.005) continue
      const gap = Math.abs(dayNumber(e.date) - dayNumber(r.date))
      const reach = e.source === 'manual' ? 1 : 3
      const end = dayNumber(e.date) + reach
      if (gap <= reach && (end < ends || (end === ends && gap < best))) {
        hit = e
        ends = end
        best = gap
      }
    }
    if (hit) {
      used.add(hit.id)
      matched.add(r.id)
    }
  }
  return matched
}
