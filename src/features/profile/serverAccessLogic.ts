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

/** The server's answer when the sync sign-in it was given isn't valid (expired, say). */
const REFUSED_SIGN_IN = /sign in to sync on this device first/i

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
  const status = typeof e === 'object' && e && 'status' in e ? Number((e as { status: unknown }).status) : 0
  const message = e instanceof Error ? e.message : String(e ?? '')
  if (isForgottenDevice(status, message)) return 'stale-device'
  // Registering this device was refused: the sync sign-in needs renewing. Other 401s and
  // 403s come from Whoop, Google, the bank and so on, and say nothing about access.
  if (status === 401 && REFUSED_SIGN_IN.test(message)) return 'signed-out'
  if (/sign in to sync first/i.test(message)) return 'signed-out'
  if (/reach|connection|offline|network/i.test(message)) return 'offline'
  if (/isn’t set up in this version|aren’t set up in this version/i.test(message)) return 'not-configured'
  return 'unknown'
}

/** The message to show for a failed server call: the error's own, or `fallback`. */
export function serverErrorMessage(e: unknown, fallback = 'Something went wrong.'): string {
  return e instanceof Error && e.message ? e.message : fallback
}
