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

const SYMBOLS: [RegExp, string][] = [
  [/£/, 'GBP'],
  [/€/, 'EUR'],
  [/﷼|ر\.?\s?س|\bSR\b/i, 'SAR'],
  [/د\.?\s?إ/, 'AED'],
  [/US\$/, 'USD'],
  [/¥/, 'JPY'],
  [/₹/, 'INR'],
  [/₺/, 'TRY'],
  [/\$/, 'USD'],
]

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

/**
 * "£4.20" → { amount: 4.2, currency: 'GBP', negative: false }; unknown currency →
 * `fallback`. `amount` is always positive; `negative` says it was a minus (a refund).
 */
export function readAmount(raw: string, fallback: string): { amount: number; currency: string; negative: boolean } | null {
  const text = raw.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/٫/g, '.').replace(/٬/g, ',')
  const code = text.match(/\b([A-Z]{3})\b/)?.[1]
  const currency = code ?? SYMBOLS.find(([re]) => re.test(text))?.[1] ?? fallback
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

/** "Revolut", "Mada ••1234" → a short name for where it was paid from. */
export function cardName(card: string | undefined): string {
  const c = (card ?? '').trim()
  if (!c) return 'Apple Pay'
  if (/revolut/i.test(c)) return 'Revolut'
  return c.slice(0, 30)
}

export const AMOUNT_MISSING = 'amount missing'

export const REFUND = 'Refund'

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
