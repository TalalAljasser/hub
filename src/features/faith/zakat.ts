/**
 * Zakat on wealth: 2.5% of what you own (after debts due now), once it's at or above
 * the nisab (85 g of gold or 595 g of silver) and has been held for a lunar year.
 */

export const NISAB_GOLD_GRAMS = 85
export const NISAB_SILVER_GRAMS = 595
export const ZAKAT_RATE = 0.025
export const GRAMS_PER_TROY_OUNCE = 31.1034768

export type Karat = 24 | 22 | 21 | 18
export const KARATS: Karat[] = [24, 22, 21, 18]

export interface ZakatInputs {
  /** Cash, bank accounts and savings */
  cash: number
  /** Gold you own, grams, and how pure it is */
  goldGrams: number
  goldKarat: Karat
  silverGrams: number
  /** Shares, funds, crypto, business stock: what they'd sell for */
  investments: number
  /** Money owed to you that you expect back */
  owedToYou: number
  /** Debts and bills due now */
  debts: number
  /** Price of a gram of pure (24k) gold, in the currency */
  goldPrice: number
  /** Price of a gram of silver */
  silverPrice: number
  basis: 'gold' | 'silver'
}

export const EMPTY_INPUTS: ZakatInputs = {
  cash: 0,
  goldGrams: 0,
  goldKarat: 24,
  silverGrams: 0,
  investments: 0,
  owedToYou: 0,
  debts: 0,
  goldPrice: 0,
  silverPrice: 0,
  basis: 'silver',
}

export interface ZakatResult {
  gold: number
  silver: number
  /** Everything counted, less debts (never below 0) */
  total: number
  /** The nisab in the currency; null without a price to work it out */
  nisab: number | null
  /** At or above the nisab */
  above: boolean
  /** What's due (0 below the nisab or without a price) */
  due: number
  /** 2.5% of the total, whether or not it's due */
  wouldBe: number
}

const clean = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0)
const cents = (n: number) => Math.round(n * 100) / 100

export function calculateZakat(i: ZakatInputs): ZakatResult {
  const karat = KARATS.includes(i.goldKarat) ? i.goldKarat : 24
  const gold = cents(clean(i.goldGrams) * (karat / 24) * clean(i.goldPrice))
  const silver = cents(clean(i.silverGrams) * clean(i.silverPrice))
  const total = cents(Math.max(0, clean(i.cash) + gold + silver + clean(i.investments) + clean(i.owedToYou) - clean(i.debts)))
  const price = i.basis === 'gold' ? clean(i.goldPrice) : clean(i.silverPrice)
  const nisab = price > 0 ? cents(price * (i.basis === 'gold' ? NISAB_GOLD_GRAMS : NISAB_SILVER_GRAMS)) : null
  const above = nisab !== null && total > 0 && total >= nisab
  const wouldBe = cents(total * ZAKAT_RATE)
  return { gold, silver, total, nisab, above, due: above ? wouldBe : 0, wouldBe }
}

/** A price per troy ounce → per gram. */
export function perGram(perOunce: number): number {
  return perOunce / GRAMS_PER_TROY_OUNCE
}

/** The last calculation and the zakat date (synced). */
export interface ZakatPrefs {
  /** Inputs of the last saved calculation */
  inputs?: ZakatInputs
  currency?: string
  /** When it was saved (ms) */
  savedAt?: number
  /** When the gold and silver prices were fetched (ms), if they were */
  pricesAt?: number
  /** What was due then */
  due?: number
  total?: number
  /** A day in your zakat year (yyyy-MM-dd); it comes round each Hijri year */
  date?: string
  /** Remind a week before and on the day */
  remind: boolean
}

export const ZAKAT_KEY = 'zakat'
export const DEFAULT_ZAKAT: ZakatPrefs = { remind: true }
