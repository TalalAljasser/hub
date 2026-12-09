import { APP_NAME } from '../../config'
import { LANG, t } from '../../i18n'

/**
 * Whether this device can use the Hub server (reminders, email, AI, Siri, calendar
 * links, Whoop, Apple Pay) right now. Anyone signed in to sync can: these helpers turn a
 * failed call into one state (signed out, offline…) instead of raw errors.
 */

/**
 * - ok: the server answers for this account
 * - signed-out: needs sync sign-in first
 * - offline: no connection (or the server can't be reached)
 * - not-configured: this copy of Hub has no server
 * - unknown: not checked yet, or the server had a problem
 * - owner-only: no longer happens (the server is open to everyone signed in); kept so
 *   older checks for it still compile until they're removed
 */
export type ServerAccess = 'ok' | 'owner-only' | 'signed-out' | 'offline' | 'not-configured' | 'unknown'

const HOUR = 3_600_000

/** How long a result is trusted before checking again. Others aren't kept. */
const KEEP: Partial<Record<ServerAccess, number>> = { ok: 12 * HOUR }

export interface AccessCache {
  /** The sync account it's for */
  user: string
  access: ServerAccess
  at: number
}

/** A saved result still good for this account, or null. */
export function cachedAccess(c: AccessCache | null | undefined, user: string, now: number): ServerAccess | null {
  if (!c || c.user !== user) return null
  const keep = KEEP[c.access]
  return keep && now - c.at < keep ? c.access : null
}

export function worthKeeping(access: ServerAccess): boolean {
  return KEEP[access] !== undefined
}

/** The server's answer when the sync sign-in it was given isn't valid (expired, say). The server's words are always English. */
const REFUSED_SIGN_IN = /sign in to sync on this device first/i

/**
 * The app's own errors (lib/push) that say something about access, compared whole in the
 * app's language, so they're recognised in Arabic as well as English.
 */
function ownError(message: string): ServerAccess | null {
  const app = { app: APP_NAME }
  if (message === t('Sign in to sync first (Settings → Sync & account).')) return 'signed-out'
  const offline = [
    t('Couldn’t reach the reminder server. Check your connection.'),
    t('Couldn’t reach the {app} server. Check your connection.', app),
    t('Couldn’t confirm your sign-in. Check your connection and try again.'),
  ]
  if (offline.includes(message)) return 'offline'
  if (message === t('The {app} server isn’t set up in this version.', app) || message === t('Reminders aren’t set up in this version of {app}.', app)) return 'not-configured'
  return null
}

/**
 * True when the server no longer knows this device (its own sign-in failed), so the app
 * should forget it and register again. Not for 401s passed on from Whoop, Google and the
 * rest: those mean that one connection needs signing in again.
 */
export function isForgottenDevice(status: number, message: string): boolean {
  return status === 401 && /^(unknown device|not signed in)\.?$/i.test(message.trim())
}

/**
 * What a failed server call says about access. 'stale-device': the server forgot this
 * device (it's re-registered on the next call), so try once more.
 */
export function classifyServerError(e: unknown): ServerAccess | 'stale-device' {
  const status = statusOf(e)
  const message = e instanceof Error ? e.message : String(e ?? '')
  if (isForgottenDevice(status, message)) return 'stale-device'
  // Registering this device was refused: the sync sign-in needs renewing.
  if (status === 401 && REFUSED_SIGN_IN.test(message)) return 'signed-out'
  // Any other answer means the server was reached. Other 401s and 403s come from Whoop,
  // Google, the bank and so on, and say nothing about access.
  if (status) return 'unknown'
  // No status: the app's own error (in its language), or one from the browser (English).
  const own = ownError(message)
  if (own) return own
  if (/sign in to sync first/i.test(message)) return 'signed-out'
  if (/reach|connection|offline|network/i.test(message)) return 'offline'
  if (/isn’t set up in this version|aren’t set up in this version/i.test(message)) return 'not-configured'
  return 'unknown'
}

/** The HTTP status a failed server call carries (0 when it never got an answer). */
function statusOf(e: unknown): number {
  return typeof e === 'object' && e && 'status' in e ? Number((e as { status: unknown }).status) || 0 : 0
}

/** A code the server sends in place of words (e.g. 'ai_paused'); the app words those itself. */
const CODE = /^[a-z]+(_[a-z]+)+$/

/** What a server answer means, by its status, for when its own (English) words can't be shown. */
function statusText(status: number, message: string): string | null {
  if (status === 403 && /coming soon/i.test(message)) return t('Coming soon.')
  if (status === 401 || status === 409) return t('This connection needs signing in again. Connect it again, then try again.')
  if (status === 403) return t('That wasn’t allowed.')
  if (status === 404) return t('That’s no longer there.')
  if (status === 429) return t('Too many requests at once. Wait a minute and try again.')
  if (status === 502) return t('The service didn’t answer properly. Try again in a moment.')
  if (status === 503) return t('This isn’t available on the {app} server right now. Try again later.', { app: APP_NAME })
  return null
}

/**
 * The message to show for a failed server call: the error's own, or `fallback`. The app's
 * own errors are already in its language; the server's words are English, so in another
 * language its answer is told by its status instead.
 */
export function serverErrorMessage(e: unknown, fallback = t('Something went wrong.')): string {
  if (!(e instanceof Error) || !e.message) return fallback
  const status = statusOf(e)
  // No status: the app's own words. A code (AiError and the like): already worded by the app.
  if (!status || 'code' in e) return e.message
  if (CODE.test(e.message)) return fallback
  if (LANG === 'en') return e.message
  return statusText(status, e.message) ?? fallback
}
