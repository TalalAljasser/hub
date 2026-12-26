import { addDays } from 'date-fns'
import { useCallback, useEffect, useState } from 'react'
import { readBank, type BankTx } from '../features/money/bank'
import { expensesBetween, importRows } from '../features/money/store'
import { t } from '../i18n'
import { fromKey, toKey } from './dates'
import { DEFAULT_MONEY_PREFS, getPref, setPref, usePref, type MoneyPrefs } from './prefs'
import { noteServerError, serverErrorMessage } from '../features/profile/serverAccess'
import { ApiError, PUSH_CONFIGURED, serverApi } from './push'

/**
 * Bank link (through Enable Banking) via the Hub server, which keeps the bank session. New
 * booked transactions are added to Money every few hours (and on "Sync now").
 * The state is synced, so both devices know when it last ran.
 */

export interface BankAccount {
  uid: string
  name: string
  currency: string
  last4?: string
}

export interface BankState {
  /** The server has Enable Banking keys. */
  configured: boolean
  connected: boolean
  /** The bank's consent ran out (or was withdrawn): link again. */
  expired?: boolean
  bank?: string
  /** The bank's country on Enable Banking, e.g. GB */
  country?: string
  accounts?: BankAccount[]
  /** ISO time the bank access ends */
  validUntil?: string
  /** Last successful sync (ms) */
  syncedAt?: number
  /** How many the last sync added */
  lastAdded?: number
  error?: string
}

export const BANK_KEY = 'bank'
export const DEFAULT_BANK: BankState = { configured: true, connected: false }
const SYNC_EVERY = 6 * 60 * 60_000
/** First sync reaches back this far (banks may give less). */
const FIRST_DAYS = 365
/** Later syncs look back a bit, for transactions booked late. */
const OVERLAP_DAYS = 10

interface StatusResponse {
  configured: boolean
  connected: boolean
  expired?: boolean
  bank?: string
  country?: string
  accounts?: BankAccount[]
  validUntil?: string
}

export async function refreshBankStatus(): Promise<BankState> {
  const s = await serverApi<StatusResponse>('/bank/status')
  const patch: Partial<BankState> = {
    configured: s.configured,
    connected: s.connected,
    expired: !!s.expired,
    bank: s.bank,
    country: s.country,
    accounts: s.accounts,
    validUntil: s.validUntil,
  }
  await setPref<BankState>(BANK_KEY, patch)
  return getPref<BankState>(BANK_KEY, DEFAULT_BANK)
}

/** Opens the bank's own sign-in page (`bank` as Enable Banking names it in `country`); it comes back to Money when done. */
export async function connectBank(country: string, bank: string): Promise<void> {
  const { url } = await serverApi<{ url: string }>('/bank/start', 'POST', { country, bank, returnTo: location.origin + location.pathname })
  location.href = url
}

/** Unlinks the bank. Transactions already added stay. */
export async function disconnectBank(): Promise<void> {
  await serverApi('/bank', 'DELETE')
  await setPref<BankState>(BANK_KEY, { connected: false, expired: false, accounts: [], validUntil: undefined, syncedAt: undefined, error: undefined })
}

let syncing: Promise<number> | null = null

/** Adds new booked transactions; returns how many were added. */
export function syncBank(): Promise<number> {
  syncing ??= (async () => {
    try {
      const state = await getPref<BankState>(BANK_KEY, DEFAULT_BANK)
      const back = state.syncedAt ? OVERLAP_DAYS : FIRST_DAYS
      const since = state.syncedAt ? new Date(state.syncedAt) : new Date()
      const from = toKey(addDays(since, -back))
      let res: { from: string; accounts: BankAccount[]; validUntil: string; transactions: BankTx[] }
      try {
        res = await serverApi(`/bank/transactions?from=${from}`)
      } catch (e) {
        noteServerError(e)
        const msg = serverErrorMessage(e, t('Couldn’t reach the bank.'))
        const expired = e instanceof ApiError && e.status === 409
        await setPref<BankState>(BANK_KEY, expired ? { connected: false, expired: true, error: msg } : { error: msg })
        throw e
      }
      const dates = res.transactions.map((t) => t.date).sort()
      let added = 0
      if (dates.length) {
        const existing = await expensesBetween(toKey(addDays(fromKey(dates[0]), -3)), toKey(addDays(fromKey(dates[dates.length - 1]), 3)))
        const { categories } = await getPref<MoneyPrefs>('money', DEFAULT_MONEY_PREFS)
        const { rows } = readBank(res.transactions, { categories, existing, via: state.bank ?? t('Bank') })
        added = await importRows(rows, state.bank ?? t('Bank'))
      }
      await setPref<BankState>(BANK_KEY, {
        connected: true,
        expired: false,
        accounts: res.accounts,
        validUntil: res.validUntil,
        syncedAt: Date.now(),
        lastAdded: added,
        error: undefined,
      })
      return added
    } finally {
      syncing = null
    }
  })()
  return syncing
}

/** For the background tick: syncs when linked and it's been a while. */
export async function syncBankIfDue(): Promise<void> {
  const state = await getPref<BankState>(BANK_KEY, DEFAULT_BANK)
  if (!state.connected || state.expired) return
  if (state.syncedAt && Date.now() - state.syncedAt < SYNC_EVERY) return
  await syncBank()
}

/** Days until the bank access ends (rounded down), or undefined. */
export function daysLeft(validUntil: string | undefined, now = Date.now()): number | undefined {
  if (!validUntil) return undefined
  const ms = Date.parse(validUntil) - now
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 86_400_000)) : undefined
}

/** The bank link's state, checked with the server when Money → Import opens. */
export function useBank(): {
  state: BankState
  available: boolean
  busy: boolean
  error: string
  sync: () => Promise<void>
  connect: (country: string, bank: string) => Promise<void>
  disconnect: () => Promise<void>
} {
  const [state] = usePref<BankState>(BANK_KEY, DEFAULT_BANK)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!PUSH_CONFIGURED || !navigator.onLine) return
    refreshBankStatus().catch((e: unknown) => {
      noteServerError(e)
      console.warn('Bank status:', e)
    })
  }, [])

  const run = useCallback(async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      noteServerError(e)
      setError(serverErrorMessage(e))
    } finally {
      setBusy(false)
    }
  }, [])

  return {
    state,
    available: PUSH_CONFIGURED,
    busy,
    error,
    sync: () => run(syncBank),
    connect: (country: string, bank: string) => run(() => connectBank(country, bank)),
    disconnect: () => run(disconnectBank),
  }
}
