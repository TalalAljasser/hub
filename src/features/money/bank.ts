import { msg } from '../../i18n'
import type { Expense } from '../../types'
import { guessCategory } from './categories'
import { SKIP_INTERNAL, dayNumber, isInternalRevolut, stableHash, type ImportRow } from './csv'

/** A transaction from the bank link (see server/src/bank.ts). Positive = money out. */
export interface BankTx {
  /** The bank's own reference for it */
  id: string
  /** Which linked account */
  account: string
  /** yyyy-MM-dd */
  date: string
  amount: number
  currency: string
  description: string
  /** false while it's still pending */
  booked: boolean
  mcc?: string
}

/** Why transactions were skipped (shown with t()). */
export const SKIP_PENDING = msg('Still pending')
export const SKIP_DUPLICATE = msg('Already in Hub from a statement or typed in')

/** Same transaction → same id, every sync. */
export function bankId(tx: Pick<BankTx, 'account' | 'id'>): string {
  return `bank-${stableHash(`${tx.account}|${tx.id}`)}`
}

/** Top-ups, currency exchanges and moves between your own pockets/savings aren't spending. */
export function isInternalBank(description: string): boolean {
  const d = description.trim()
  return isInternalRevolut('', '', d) || /^exchanged\s+(to|from)\b/i.test(d) || /^((apple|google) pay\s+)?top[- ]?up(\s+(by|from|via|with)\b|$)/i.test(d)
}

/**
 * Bank transactions → rows to import. Pending ones wait until they're booked; internal
 * moves are left out; and anything already in Hub — imported from a CSV statement
 * (same amount within 3 days) or typed in by hand (within a day) — isn't added twice.
 * `existing` should be the expenses around the same dates.
 */
export function readBank(
  txs: BankTx[],
  opts: { categories: string[]; existing: Expense[]; via?: string },
): { rows: ImportRow[]; skipped: { reason: string; count: number }[] } {
  const skips = new Map<string, number>()
  const skip = (reason: string) => skips.set(reason, (skips.get(reason) ?? 0) + 1)
  const ids = new Set(opts.existing.map((e) => e.id))
  // Earlier copies of the same money from elsewhere: typed in, or a CSV statement.
  const others = opts.existing.filter((e) => !e.id.startsWith('bank-'))
  // Rows from the bank link under an id this sync doesn't have: the same bank, linked again
  // before accounts kept their ids. Same day and amount means the same payment.
  const synced = new Set(txs.map(bankId))
  const relinked = opts.existing.filter((e) => e.id.startsWith('bank-') && !synced.has(e.id) && (!e.via || !opts.via || e.via === opts.via))
  const used = new Set<string>()
  const rows: ImportRow[] = []

  const seen = new Set<string>()
  for (const tx of [...txs].sort((a, b) => a.date.localeCompare(b.date))) {
    const id = bankId(tx)
    if (seen.has(id)) continue
    seen.add(id)
    if (!tx.booked) {
      skip(SKIP_PENDING)
      continue
    }
    if (isInternalBank(tx.description)) {
      skip(SKIP_INTERNAL)
      continue
    }
    if (!tx.amount) continue
    if (!ids.has(id)) {
      const day = dayNumber(tx.date)
      const twin = relinked.find((e) => !used.has(e.id) && e.currency === tx.currency && e.date === tx.date && Math.abs(e.amount - tx.amount) < 0.005) ?? others.find(
        (e) =>
          !used.has(e.id) &&
          e.currency === tx.currency &&
          Math.abs(e.amount - tx.amount) < 0.005 &&
          Math.abs(dayNumber(e.date) - day) <= (e.source === 'manual' ? 1 : 3),
      )
      if (twin) {
        used.add(twin.id)
        skip(SKIP_DUPLICATE)
        continue
      }
    }
    rows.push({
      id,
      date: tx.date,
      amount: tx.amount,
      currency: tx.currency,
      description: tx.description,
      category: guessCategory(tx.description, opts.categories),
    })
  }
  return { rows, skipped: [...skips.entries()].map(([reason, count]) => ({ reason, count })) }
}

/* ---------- Which bank to link ---------- */

/**
 * Countries the bank link can reach: open banking through Enable Banking covers banks in
 * the UK and the European Economic Area. Elsewhere, a CSV statement is the way in.
 */
export const BANK_COUNTRIES = [
  'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GB', 'GR', 'HR', 'HU', 'IE',
  'IS', 'IT', 'LI', 'LT', 'LU', 'LV', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK',
]

/** The country the bank picker starts on: where you live, else the device's region, if the link reaches it. */
export function defaultBankCountry(home: string | undefined, locale = Intl.DateTimeFormat().resolvedOptions().locale): string | undefined {
  let region: string | undefined
  try {
    region = new Intl.Locale(locale).region
  } catch {
    region = undefined
  }
  return [home, region].map((c) => c?.toUpperCase()).find((c): c is string => !!c && BANK_COUNTRIES.includes(c))
}
