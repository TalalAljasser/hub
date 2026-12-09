/** Currencies offered in pickers (the main currency and per-expense currency). */
export const CURRENCIES = ['SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'EGP', 'GBP', 'EUR', 'USD'] as const

/** Extra ISO codes recognised when typed ("coffee 4.5 chf") or found in a statement. */
const MORE_CODES = ['JPY', 'CHF', 'CAD', 'AUD', 'INR', 'JOD', 'CNY', 'SGD', 'MYR', 'PLN', 'SEK', 'NOK', 'DKK', 'CZK', 'HUF', 'NZD', 'HKD', 'ZAR', 'MXN', 'BRL', 'THB', 'IDR', 'PKR', 'LKR', 'KRW', 'RON', 'BGN', 'ISK', 'ILS', 'TRY', 'MAD', 'TND', 'LBP', 'IQD', 'RUB', 'PHP', 'VND']

const KNOWN = new Set<string>([...CURRENCIES, ...MORE_CODES])

export function isCurrencyCode(code: string): boolean {
  return KNOWN.has(code.toUpperCase())
}

/** Main currency first, then the common ones, plus `extra` if it isn't already there. */
export function currencyOptions(extra?: string): string[] {
  const list: string[] = [...CURRENCIES]
  if (extra && !list.includes(extra)) list.push(extra)
  return list
}

const cache = new Map<string, Intl.NumberFormat | null>()

function formatter(currency: string, whole: boolean): Intl.NumberFormat | null {
  const key = `${currency}|${whole}`
  if (!cache.has(key)) {
    let f: Intl.NumberFormat | null = null
    try {
      f = new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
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
 * Money with Intl: "SAR 18", "SAR 32.50", "£4.50". Whole amounts drop the
 * decimals; `whole` rounds everything (for big totals and tiles).
 */
export function formatMoney(value: number, currency: string, opts: { whole?: boolean } = {}): string {
  const abs = Math.abs(value)
  const whole = opts.whole || Math.abs(abs - Math.round(abs)) < 0.0005
  const f = formatter(currency, whole)
  const body = f ? f.format(abs) : `${currency} ${abs.toLocaleString(undefined, { maximumFractionDigits: whole ? 0 : 2 })}`
  return value < 0 && abs >= 0.0005 ? `−${body}` : body
}

/** An expense as shown in lists: spending plain, money in with a plus ("+SAR 5,000"). */
export function formatExpense(amount: number, currency: string): string {
  return amount < 0 ? `+${formatMoney(-amount, currency)}` : formatMoney(amount, currency)
}

/** A plain number with grouping, for inputs and short labels. */
export function formatNumber(n: number, digits = 2): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: digits })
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
