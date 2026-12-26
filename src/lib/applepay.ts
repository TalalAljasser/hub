import { readPayments, type Payment } from '../features/money/applepay'
import { importRows } from '../features/money/store'
import { DEFAULT_MONEY_PREFS, getPref, setPref, type MoneyPrefs } from './prefs'
import { serverApi } from './push'

/**
 * Apple Pay auto-log: an iPhone automation sends each card tap to a secret link on the
 * Hub server; the app adds them to Money. The link itself stays on the device that
 * made it (never synced or backed up).
 */

export interface ApplePayPrefs {
  /** A pay link exists, so devices collect payments. */
  on: boolean
  /** When the current link was made (ms): an older copy on another device is no longer shown */
  made?: number
  /** Last time payments were added (ms), and how many */
  lastAt?: number
  lastAdded?: number
}

export const PAY_LINK_KEY = 'pay-link'
export const DEFAULT_APPLE_PAY: ApplePayPrefs = { on: false }

export async function createPayLink(): Promise<{ url: string; made: number }> {
  const { url } = await serverApi<{ url: string }>('/pay-link', 'POST')
  const made = Date.now()
  await setPref<ApplePayPrefs>('applepay', { on: true, made })
  return { url, made }
}

export async function removePayLink(): Promise<void> {
  await serverApi('/pay-link', 'DELETE')
  await setPref<ApplePayPrefs>('applepay', { on: false })
}

let pulling: Promise<number> | null = null

/** Adds waiting Apple Pay payments to Money. Returns how many were added. */
export function pullPayments(): Promise<number> {
  pulling ??= (async () => {
    try {
      const payments = await serverApi<Payment[]>('/payments')
      if (!payments.length) return 0
      const money = await getPref<MoneyPrefs>('money', DEFAULT_MONEY_PREFS)
      const rows = readPayments(payments, { categories: money.categories, fallbackCurrency: money.currency })
      let added = 0
      for (const via of new Set(rows.map((r) => r.via))) added += await importRows(rows.filter((r) => r.via === via), via)
      await serverApi('/payments/ack', 'POST', { ids: payments.map((p) => p.id) })
      if (added) await setPref<ApplePayPrefs>('applepay', { lastAt: Date.now(), lastAdded: added })
      return added
    } finally {
      pulling = null
    }
  })()
  return pulling
}
