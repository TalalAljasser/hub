import { addDays } from 'date-fns'
import { toKey } from '../../lib/dates'
import { currencyOf } from './applepay'
import { INCOME, findCategory, guessCategory, matchCategoryName } from './categories'
import { isCurrencyCode } from './format'

/** Arabic-Indic and Persian digits (and Arabic separators) to plain ASCII. */
export function normalizeDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',')
}

/**
 * A plain number as typed: 18, 32.5, .5, 1,250.50 (comma thousands) or 32,5
 * (comma decimal). NaN when it isn't one.
 */
export function readNumber(s: string): number {
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return Number(s.replace(/,/g, ''))
  if (/^\d+,\d{1,2}$/.test(s)) return Number(s.replace(',', '.'))
  if (/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return Number(s)
  return NaN
}

/** Signs read in quick add: "$12", "£4.50", "€3" (a bare $ is US dollars). */
const SYMBOL = /^[$£€]$/
const symbolCurrency = (sign: string) => currencyOf(sign, 'USD')

/** Currency words that could also be ordinary English words aren't read on their own. */
const AMBIGUOUS = new Set(['TRY', 'MAD', 'ALL', 'TOP'])

interface AmountToken {
  index: number
  value: number
  plus: boolean
  currency?: string
  /** Sign, symbol or code attached: clearly the amount. */
  marked: boolean
}

function readAmountToken(tok: string, index: number): AmountToken | null {
  const m = /^([+-]?)([$£€]?)([+-]?)([\d.,]+)([a-z]{3})?$/i.exec(tok)
  if (!m) return null
  const [, sign1, symbol, sign2, num, code] = m
  const value = readNumber(num)
  if (!Number.isFinite(value)) return null
  if (code && !isCurrencyCode(code)) return null
  const sign = sign1 || sign2
  const currency = symbol ? symbolCurrency(symbol) : code ? code.toUpperCase() : undefined
  return { index, value, plus: sign === '+', currency, marked: !!(sign || symbol || code) }
}

export interface QuickEntry {
  /** As stored: positive = spent, negative = money in. */
  amount: number
  note: string
  category: string
  /** Only when typed ("4.5 gbp", "$12"); otherwise use the main currency. */
  currency?: string
  /** yyyy-MM-dd */
  date: string
}

/**
 * Reads quick-add text like "coffee 18", "18 coffee", "groceries 120 tamimi",
 * "+5000 salary" (a leading + is money in), "lunch 45 yesterday" or
 * "£4.50 latte". Returns null when there's no amount.
 */
export function parseQuickAdd(text: string, categories: string[], now: Date = new Date()): QuickEntry | null {
  const tokens = normalizeDigits(text).trim().split(/\s+/).filter(Boolean)
  if (tokens.length === 0) return null

  const amounts: AmountToken[] = []
  tokens.forEach((t, i) => {
    const a = readAmountToken(t, i)
    if (a && a.value > 0) amounts.push(a)
  })
  if (amounts.length === 0) return null
  // Prefer an amount with a sign, symbol or currency; otherwise the largest number
  // ("2 coffees 30" is 30, "18 coffee for 2" is 18).
  const marked = amounts.filter((a) => a.marked)
  const pick = (marked.length ? marked : amounts).reduce((best, a) => (a.value > best.value ? a : best))

  let currency = pick.currency
  let date = toKey(now)
  const rest: string[] = []
  tokens.forEach((t, i) => {
    if (i === pick.index) return
    const lower = t.toLowerCase()
    if (lower === 'today') return
    if (lower === 'yesterday') {
      date = toKey(addDays(now, -1))
      return
    }
    if (!currency && /^[a-z]{3}$/i.test(t) && isCurrencyCode(t) && !AMBIGUOUS.has(t.toUpperCase())) {
      currency = t.toUpperCase()
      return
    }
    if (SYMBOL.test(t) && !currency) {
      currency = symbolCurrency(t)
      return
    }
    rest.push(t)
  })

  const note = rest.join(' ')
  let category: string
  const named = matchCategoryName(note, categories)
  if (named) category = named.category
  else if (pick.plus) category = findCategory(INCOME, categories) ?? INCOME
  else category = guessCategory(note, categories)

  return { amount: pick.plus ? -pick.value : pick.value, note, category, currency, date }
}
