import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { db } from '../../db'
import { toKey } from '../../lib/dates'
import { round } from './format'

/**
 * Exchange rates from open.er-api.com (free, no key, allows web pages to read it).
 * Kept on the device and refreshed once a day; with no internet the last rates are
 * used, and with none saved yet amounts simply aren't converted.
 */

export interface FxRates {
  /** Currency the rates are per one of, e.g. GBP */
  base: string
  /** 1 base = rates[X] of X */
  rates: Record<string, number>
  /** The provider's last update, yyyy-MM-dd */
  date: string
  /** When this device fetched them (ms) */
  fetchedAt: number
}

/** kv: { [base]: FxRates } */
export const FX_KEY = 'fx-rates'
const TIMEOUT_MS = 12_000

export const fxUrl = (base: string) => `https://open.er-api.com/v6/latest/${encodeURIComponent(base.toUpperCase())}`

/** The provider's JSON → rates; null when it isn't a usable answer. */
export function parseRates(json: unknown, fetchedAt = Date.now()): FxRates | null {
  const j = json as { result?: string; base_code?: string; rates?: Record<string, unknown>; time_last_update_unix?: number } | null
  if (!j || j.result !== 'success' || typeof j.base_code !== 'string' || !j.rates || typeof j.rates !== 'object') return null
  const rates: Record<string, number> = {}
  for (const [k, v] of Object.entries(j.rates)) if (typeof v === 'number' && Number.isFinite(v) && v > 0) rates[k] = v
  if (!Object.keys(rates).length) return null
  const updated = typeof j.time_last_update_unix === 'number' ? new Date(j.time_last_update_unix * 1000) : new Date(fetchedAt)
  return { base: j.base_code, rates, date: toKey(updated), fetchedAt }
}

/** Rates fetched today (local day) don't need fetching again. */
export function isFresh(r: Pick<FxRates, 'fetchedAt'> | null | undefined, now: Date = new Date()): boolean {
  return !!r && toKey(new Date(r.fetchedAt)) === toKey(now)
}

/** Rate to turn 1 `from` into `to`; null when unknown. Works through the base for other pairs. */
export function rate(from: string, to: string, r: FxRates | null | undefined): number | null {
  const f = from.toUpperCase()
  const t = to.toUpperCase()
  if (f === t) return 1
  if (!r) return null
  const perBase = (c: string) => (c === r.base ? 1 : r.rates[c])
  const a = perBase(f)
  const b = perBase(t)
  if (!a || !b) return null
  return b / a
}

/** `amount` in `from` as `to` (rounded to 3 places); null when there's no rate. */
export function convert(amount: number, from: string, to: string, r: FxRates | null | undefined): number | null {
  const x = rate(from, to, r)
  return x === null ? null : round(amount * x)
}

async function cached(base: string): Promise<FxRates | null> {
  const all = (await db.kv.get(FX_KEY))?.value as Record<string, FxRates> | undefined
  return all?.[base.toUpperCase()] ?? null
}

const inflight = new Map<string, Promise<FxRates | null>>()

/**
 * Today's rates for `base`: saved ones if fetched today, otherwise fresh ones from the
 * internet, falling back to the last saved (or null) when that fails. Never throws.
 */
export function loadRates(base: string, opts: { force?: boolean } = {}): Promise<FxRates | null> {
  const b = base.toUpperCase()
  if (!/^[A-Z]{3}$/.test(b)) return Promise.resolve(null)
  const running = inflight.get(b)
  if (running) return running
  const job = (async () => {
    const saved = await cached(b).catch(() => null)
    if (!opts.force && isFresh(saved)) return saved
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return saved
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
      const res = await fetch(fxUrl(b), { signal: ctrl.signal }).finally(() => clearTimeout(timer))
      if (!res.ok) return saved
      const fresh = parseRates(await res.json())
      if (!fresh || fresh.base !== b) return saved
      await db.transaction('rw', db.kv, async () => {
        const all = ((await db.kv.get(FX_KEY))?.value as Record<string, FxRates> | undefined) ?? {}
        await db.kv.put({ key: FX_KEY, value: { ...all, [b]: fresh } })
      })
      return fresh
    } catch {
      return saved
    }
  })().finally(() => inflight.delete(b))
  inflight.set(b, job)
  return job
}

/**
 * Rates for `base` (undefined: none wanted). Shows the saved ones straight away and
 * refreshes them in the background once a day. null until any are known.
 */
export function useRates(base: string | undefined): FxRates | null {
  const b = base?.toUpperCase() ?? ''
  const saved = useLiveQuery(async () => (b ? await cached(b) : null), [b])
  const stale = !!b && saved !== undefined && !isFresh(saved)
  useEffect(() => {
    if (stale) void loadRates(b)
  }, [b, stale])
  return saved ?? null
}
