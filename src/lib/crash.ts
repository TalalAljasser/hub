/**
 * Crash reports, only for people who turn them on (Settings → Privacy & data). When part
 * of the app breaks, the error and where it happened go to the Hub server's logs (kept
 * 3 days), never the person's data. The choice is this device's own, not synced.
 */
import { SERVER_URL } from '../config'
import { LANG } from '../i18n'

const KEY = 'hub-crash-reports'
/** At most this many reports a session, each different. */
const MAX = 5
const sent = new Set<string>()

export const crashReportsAvailable = () => !!SERVER_URL

export function crashReportsOn(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function setCrashReports(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    /* private mode: stays off */
  }
}

/** The part of the app: "#/money" from "#/money/abc?x=1". */
export function whereFrom(hash: string): string {
  const first = hash.replace(/^#/, '').split(/[?#]/)[0].split('/').filter(Boolean)[0] ?? ''
  return `#/${first.replace(/[^\w-]/g, '')}`
}

/** What to send about `error`, or null for nothing worth sending. */
export function crashReport(error: unknown, hash = '') {
  const e = error instanceof Error ? error : null
  const message = (e ? `${e.name}: ${e.message}` : String(error ?? '')).slice(0, 500)
  if (!message.trim() || message === 'undefined') return null
  return { message, stack: e?.stack?.slice(0, 4000), version: __APP_VERSION__, where: whereFrom(hash), lang: LANG }
}

/** Sends a report of `error` if crash reports are on. Never throws. */
export function reportCrash(error: unknown): void {
  try {
    if (!crashReportsAvailable() || !crashReportsOn() || sent.size >= MAX) return
    const report = crashReport(error, location.hash)
    if (!report || sent.has(report.message)) return
    sent.add(report.message)
    void fetch(`${SERVER_URL}/crash`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report), keepalive: true }).catch(() => {})
  } catch {
    /* reporting must never cause a crash of its own */
  }
}

/** Reports errors nothing else caught. Call once at start. */
export function installCrashReports(): void {
  window.addEventListener('error', (e) => reportCrash(e.error ?? e.message))
  window.addEventListener('unhandledrejection', (e) => reportCrash(e.reason))
}
