import { t } from '../../i18n'
import { todayKey } from '../../lib/dates'
import { guessCategory } from './categories'
import type { ImportRow } from './csv'
import { round } from './format'

/** A payment the iPhone sent (see server/src/applepay.ts). */
export interface Payment {
  id: string
  merchant: string
  /** As the iPhone wrote it: "£4.20", "SAR 18.00", "4,20 €", or just "4.2" */
  amount: string
  card?: string
  /** The transaction type, if the Shortcut sends one (e.g. "Refund"). */
  type?: string
  /** ms */
  at: number
}

/** Dollars with a country in front: "US$", "C$", "A$", "NZ$", "HK$", "S$", "NT$", "MX$", "R$". Longest first. */
const DOLLAR_PREFIX = /(?:^|[^A-Za-z])(US|CA|AU|NZ|HK|SG|NT|MX|A|C|S|R)\$/
const DOLLARS: Record<string, string> = {
  US: 'USD',
  CA: 'CAD',
  C: 'CAD',
  AU: 'AUD',
  A: 'AUD',
  NZ: 'NZD',
  HK: 'HKD',
  SG: 'SGD',
  S: 'SGD',
  NT: 'TWD',
  MX: 'MXN',
  R: 'BRL',
}

/** Signs only one currency uses. Checked in order (E£ before £, CN¥ before the shared ¥). */
const SYMBOLS: [RegExp, string][] = [
  [/E£|ج\.?\s?م/, 'EGP'],
  [/£/, 'GBP'],
  [/€/, 'EUR'],
  [/₹/, 'INR'],
  [/₩/, 'KRW'],
  [/₺/, 'TRY'],
  [/₽/, 'RUB'],
  [/₪/, 'ILS'],
  [/₱/, 'PHP'],
  [/₫/, 'VND'],
  [/฿/, 'THB'],
  [/₦/, 'NGN'],
  [/zł/i, 'PLN'],
  [/(?:^|[^A-Za-z])RM(?![A-Za-z])/, 'MYR'],
  [/(?:^|[^A-Za-z])Rp(?![A-Za-z])/, 'IDR'],
  [/CN¥|元|\bRMB\b/, 'CNY'],
  [/円/, 'JPY'],
  [/⃁|﷼|ر\.?\s?س|\bSR\b/i, 'SAR'],
  [/د\.?\s?إ/, 'AED'],
  [/د\.?\s?ك/, 'KWD'],
  [/ر\.?\s?ق/, 'QAR'],
  [/د\.?\s?ب/, 'BHD'],
  [/ر\.?\s?ع/, 'OMR'],
]

/** Signs several currencies share: your main currency when it's one of them, else the first. */
const SHARED: [RegExp, string[]][] = [
  [/\$/, ['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'TWD', 'MXN', 'ARS', 'CLP', 'COP']],
  [/¥|￥/, ['JPY', 'CNY']],
  [/(?:^|[^A-Za-z])kr(?![A-Za-z])/i, ['SEK', 'NOK', 'DKK', 'ISK']],
]

/** The currency an amount is written in: a code ("SAR 18"), a sign ("€4"), else `fallback`. */
export function currencyOf(text: string, fallback: string): string {
  const code = text.match(/\b([A-Z]{3})\b/)?.[1]
  if (code) return code
  const dollar = DOLLAR_PREFIX.exec(text)?.[1]
  if (dollar) return DOLLARS[dollar]
  const own = SYMBOLS.find(([re]) => re.test(text))?.[1]
  if (own) return own
  const shared = SHARED.find(([re]) => re.test(text))?.[1]
  if (shared) return shared.includes(fallback) ? fallback : shared[0]
  return fallback
}

/**
 * A minus amount is money coming back: "-£3.10", "£-3.10", "−3.10", "3.10-", "(£3.10)"
 * or "£3.10 CR" (credit).
 */
export function isNegativeAmount(raw: string): boolean {
  const t = raw.trim()
  if (/^\(.*\d.*\)$/.test(t)) return true
  if (/^[^\d]*[-−–]/.test(t)) return true
  if (/\d[\d.,\s]*[-−–]\s*$/.test(t)) return true
  return /\b(CR|credit)\b/i.test(t)
}

/** Currencies written with three decimals. */
const THREE_DECIMALS = new Set(['KWD', 'BHD', 'OMR', 'JOD', 'TND', 'IQD', 'LYD'])

/**
 * "£4.20" → { amount: 4.2, currency: 'GBP', negative: false }; unknown currency →
 * `fallback`. `amount` is always positive; `negative` says it was a minus (a refund).
 */
export function readAmount(raw: string, fallback: string): { amount: number; currency: string; negative: boolean } | null {
  const text = raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, '.').replace(/٬/g, ',')
  const currency = currencyOf(text, fallback)
  const m = text.match(/\d[\d.,\s  ']*/)
  if (!m) return null
  let num = m[0].replace(/[\s  ']/g, '').replace(/[.,]$/, '')
  const lastDot = num.lastIndexOf('.')
  const lastComma = num.lastIndexOf(',')
  if (lastDot >= 0 && lastComma >= 0) {
    // Whichever comes last is the decimal point: 1,234.56 or 1.234,56
    num = lastDot > lastComma ? num.replace(/,/g, '') : num.replace(/\./g, '').replace(',', '.')
  } else if (lastComma >= 0) {
    // 4,20 → 4.20 but 1,234 → 1234
    num = /,\d{1,2}$/.test(num) && num.split(',').length === 2 ? num.replace(',', '.') : num.replace(/,/g, '')
  } else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(num) && (num.split('.').length > 2 || !THREE_DECIMALS.has(currency))) {
    // Rp50.000 is fifty thousand, but KWD 1.250 is one and a quarter
    num = num.replace(/\./g, '')
  }
  const amount = Math.abs(Number(num))
  if (!Number.isFinite(amount) || amount === 0) return null
  return { amount: round(amount), currency, negative: isNegativeAmount(text) }
}

const REFUND_WORDS = /\b(refund(ed)?|return(ed)?|revers(al|ed)|chargeback)\b/i

/** A refund: the type says so, or the shop text does ("Refund: Amazon"). */
export function isRefund(p: Pick<Payment, 'merchant' | 'type'>): boolean {
  return (!!p.type && (REFUND_WORDS.test(p.type) || /\bcredit\b/i.test(p.type))) || REFUND_WORDS.test(p.merchant)
}

/** "Refund: Amazon" → "Amazon" */
function withoutRefundWords(merchant: string): string {
  return merchant
    .replace(new RegExp(REFUND_WORDS.source, 'gi'), ' ')
    .replace(/^[\s:·\-–—|]+|[\s:·\-–—|]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** "Monzo Metal" → "Monzo", "Mada ••1234" stays: a short name for where it was paid from. */
export function cardName(card: string | undefined): string {
  const c = (card ?? '').trim()
  if (!c) return 'Apple Pay'
  // The card's tier says nothing about where the money came from.
  const bank = c.replace(/\s+(metal|premium|plus|platinum|gold|silver|black|standard|ultra)$/i, '').trim()
  return (bank || c).slice(0, 30)
}

/** Saved in English in the note (shops are matched on it); showNote translates it. */
export const AMOUNT_MISSING = 'amount missing'

export const REFUND = 'Refund'

/**
 * A note as shown: the labels added here ("Refund · Amazon", "… · amount missing") in
 * the app's language. The saved note keeps the English.
 */
export function showNote(note: string | undefined): string {
  const text = note?.trim() ?? ''
  const missing = text.endsWith(` · ${AMOUNT_MISSING}`)
  let body = missing ? text.slice(0, -` · ${AMOUNT_MISSING}`.length) : text
  const refund = body.startsWith(`${REFUND} · `)
  if (refund) body = t('Refund · {shop}', { shop: body.slice(`${REFUND} · `.length) })
  return missing ? t('{note} · amount missing', { note: body }) : body
}

/**
 * Payments → rows to add. Refunds (a minus amount, a refund type, or "refund" in the
 * shop's name) are money in. The iPhone sometimes sends an amount of 0; those are
 * kept at 0 with "amount missing" in the note, so you can fill it in.
 */
export function readPayments(payments: Payment[], opts: { categories: string[]; fallbackCurrency: string }): (ImportRow & { via: string })[] {
  const rows: (ImportRow & { via: string })[] = []
  for (const p of payments) {
    const money = readAmount(p.amount, opts.fallbackCurrency)
    const refund = !!money?.negative || isRefund(p)
    const merchant = (refund ? withoutRefundWords(p.merchant) : p.merchant.trim()) || 'Apple Pay'
    const label = refund ? `${REFUND} · ${merchant}` : merchant
    const amount = money?.amount ?? 0
    rows.push({
      id: `pay-${p.id}`,
      date: todayKey(new Date(p.at)),
      amount: refund && amount ? -amount : amount,
      currency: money?.currency ?? opts.fallbackCurrency,
      description: money ? label : `${label} · ${AMOUNT_MISSING}`,
      category: guessCategory(merchant, opts.categories),
      via: cardName(p.card),
    })
  }
  return rows
}
