import { LOCALE } from '../../i18n'
import { currencyOptions as allCurrencies } from '../profile/countries'

/**
 * ISO codes recognised when typed ("coffee 4.5 chf") or found in a statement. A short
 * list on purpose: with every code, words like "all" or "cup" would read as currencies.
 */
const KNOWN = new Set<string>([
  ...['SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'EGP', 'GBP', 'EUR', 'USD'],
  ...['JPY', 'CHF', 'CAD', 'AUD', 'INR', 'JOD', 'CNY', 'SGD', 'MYR', 'PLN', 'SEK', 'NOK', 'DKK', 'CZK', 'HUF', 'NZD', 'HKD', 'ZAR', 'MXN', 'BRL'],
  ...['THB', 'IDR', 'PKR', 'LKR', 'KRW', 'RON', 'BGN', 'ISK', 'ILS', 'TRY', 'MAD', 'TND', 'LBP', 'IQD', 'RUB', 'PHP', 'VND'],
])

export function isCurrencyCode(code: string): boolean {
  return KNOWN.has(code.toUpperCase())
}

/** Currency codes for a picker: `extra` (e.g. the one in use) first, then the common ones, then the rest A–Z. */
export function currencyOptions(extra?: string): string[] {
  return allCurrencies(extra)
}

const cache = new Map<string, Intl.NumberFormat | null>()

function formatter(currency: string, whole: boolean, plus: boolean): Intl.NumberFormat | null {
  const key = `${currency}|${whole}|${plus}`
  if (!cache.has(key)) {
    let f: Intl.NumberFormat | null = null
    try {
      f = new Intl.NumberFormat(LOCALE, {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
        ...(plus ? { signDisplay: 'exceptZero' as const } : {}),
        ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}),
      })
    } catch {
      f = null
    }
    cache.set(key, f)
  }
  return cache.get(key) ?? null
}

/**
 * Money with Intl: "SAR 18", "SAR 32.50", "£4.50", "−£4.50". Whole amounts drop the
 * decimals; `whole` rounds everything (for big totals and tiles); `plus` puts a + on
 * money in ("+£5"). Intl places the symbol and sign for the language (Arabic puts them
 * elsewhere); the minus is a true minus sign (−).
 */
export function formatMoney(value: number, currency: string, opts: { whole?: boolean; plus?: boolean } = {}): string {
  const abs = Math.abs(value)
  const v = abs < 0.0005 ? 0 : value
  const whole = opts.whole || Math.abs(abs - Math.round(abs)) < 0.0005
  const f = formatter(currency, whole, !!opts.plus)
  if (!f) {
    const body = `${currency} ${abs.toLocaleString(LOCALE, { maximumFractionDigits: whole ? 0 : 2 })}`
    return v < 0 ? `−${body}` : opts.plus && v > 0 ? `+${body}` : body
  }
  return f
    .formatToParts(v)
    .map((p) => (p.type === 'minusSign' ? p.value.replace('-', '−') : p.type === 'currency' ? plainSymbol(currency, p.value) : p.value))
    .join('')
}

const plainSymbols = new Map<string, string>()

/**
 * Arabic gives some currencies a country prefix in Latin letters ("UK£", "US$"), which
 * reads backwards in right-to-left text ("£UK"). Use the plain sign (£, $) instead, the
 * way Arabic apps show them; signs that are Arabic already (ر.س.) are kept.
 */
function plainSymbol(currency: string, symbol: string): string {
  if (!/[A-Za-z]/.test(symbol) || !/[^A-Za-z\s.]/.test(symbol)) return symbol
  let plain = plainSymbols.get(currency)
  if (plain === undefined) {
    try {
      plain = new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(1).find((x) => x.type === 'currency')?.value ?? symbol
    } catch {
      plain = symbol
    }
    plainSymbols.set(currency, plain)
  }
  return plain
}

/** An expense as shown in lists: spending plain, money in with a plus ("+SAR 5,000"). */
export function formatExpense(amount: number, currency: string): string {
  return amount < 0 ? formatMoney(-amount, currency, { plus: true }) : formatMoney(amount, currency)
}

/** A plain number with grouping, for inputs and short labels. */
export function formatNumber(n: number, digits = 2): string {
  return n.toLocaleString(LOCALE, { maximumFractionDigits: digits })
}

/** Round away float noise (3 places, enough for KWD/BHD/OMR). */
export function round(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** Decimal places the currency uses: 2 for GBP, 3 for KWD, 0 for JPY. */
export function minorUnits(currency: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

/** Round to the currency's smallest unit (pennies, fils, yen). */
export function roundMoney(amount: number, currency: string): number {
  const f = 10 ** minorUnits(currency)
  return Math.round(round(amount) * f) / f
}

/** Round up to the currency's smallest unit (so "save £4.17 a week" is never short). */
export function ceilMoney(amount: number, currency: string): number {
  const f = 10 ** minorUnits(currency)
  // Float noise (4.1700000001) shouldn't push it up a whole penny.
  return Math.ceil(Math.round(amount * f * 1000) / 1000) / f
}
