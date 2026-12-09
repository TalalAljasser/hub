import { t } from '../../i18n'
import { loadRates, rate } from '../money/fx'
import { perGram } from './zakat'

/**
 * Today's gold and silver prices from gold-api.com (free, no key, allows web pages to
 * read it), in US dollars per troy ounce, turned into a price per gram in your currency
 * with the day's exchange rate. Spot prices: local jewellers' prices differ.
 */

export interface MetalPrices {
  currency: string
  /** Per gram of pure gold */
  gold: number
  /** Per gram of silver */
  silver: number
  /** When the price was set (ms) */
  at: number
}

const URL_OF = (symbol: 'XAU' | 'XAG') => `https://api.gold-api.com/price/${symbol}`

/** The provider's answer → USD per ounce; null if it isn't one. */
export function readSpot(json: unknown): { usd: number; at: number } | null {
  const j = json as { price?: unknown; currency?: unknown; updatedAt?: unknown } | null
  if (!j || typeof j.price !== 'number' || !(j.price > 0) || (j.currency !== undefined && j.currency !== 'USD')) return null
  const at = typeof j.updatedAt === 'string' ? Date.parse(j.updatedAt) : NaN
  return { usd: j.price, at: Number.isFinite(at) ? at : Date.now() }
}

async function spot(symbol: 'XAU' | 'XAG'): Promise<{ usd: number; at: number }> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 15_000)
  try {
    const res = await fetch(URL_OF(symbol), { signal: ctrl.signal })
    const out = res.ok ? readSpot(await res.json()) : null
    if (!out) throw new Error()
    return out
  } catch {
    throw new Error(t('Couldn’t get today’s prices. Type them in instead.'))
  } finally {
    clearTimeout(timer)
  }
}

/** Price per gram of gold and silver in `currency`. Throws a message fit to show. */
export async function fetchMetalPrices(currency: string): Promise<MetalPrices> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error(t('You’re offline. Type today’s prices in instead.'))
  const [gold, silver, rates] = await Promise.all([spot('XAU'), spot('XAG'), loadRates(currency)])
  const usd = rate('USD', currency, rates)
  if (usd === null) throw new Error(t('Couldn’t get the dollar rate for {currency}. Type the prices in instead.', { currency }))
  return {
    currency,
    gold: Math.round(perGram(gold.usd) * usd * 100) / 100,
    silver: Math.round(perGram(silver.usd) * usd * 1000) / 1000,
    at: Math.min(gold.at, silver.at),
  }
}
