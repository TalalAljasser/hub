/**
 * Whether this account can use the Hub server (reminders, email, AI, Siri, calendar
 * links, Whoop, Apple Pay). The server only lets in its owner and the people they allow:
 * POST /devices answers 401 "Sign in to sync on this device first." for anyone else,
 * even though they are signed in. These helpers turn that into one calm state.
 */

/**
 * - ok: the server answers for this account
 * - owner-only: signed in, but the server is only open to its owner for now
 * - signed-out: needs sync sign-in first
 * - offline: no connection (or the server can't be reached)
 * - not-configured: this copy of Hub has no server
 * - unknown: not checked yet, or the server had a problem
 */
export type ServerAccess = 'ok' | 'owner-only' | 'signed-out' | 'offline' | 'not-configured' | 'unknown'

export const OWNER_ONLY_MESSAGE = 'Reminders, email and AI aren’t available on this account yet.'

/** The rest of the explanation, for the card in Settings. */
export const OWNER_ONLY_DETAIL =
  'They run on the Hub server, which is only open to the people its owner has let in. Everything else in Hub works fully on your devices and syncs between them.'

/** What needs the server, in plain words (for the explanation's list). */
export const SERVER_FEATURES = [
  'Reminders and notifications',
  'Email (Gmail and Outlook)',
  'AI: Ask Hub, Write it properly and the rest',
  'Siri: “Add to Hub”',
  'Calendar links (Moodle, Outlook, Google)',
  'Whoop',
  'Apple Pay auto-log and bank link',
]

const HOUR = 3_600_000

/** How long a result is trusted before checking again. Others aren't kept. */
const KEEP: Partial<Record<ServerAccess, number>> = { ok: 12 * HOUR, 'owner-only': 6 * HOUR }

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

/** The server's answer when it won't register a device for this account. */
const OWNER_ONLY_REFUSAL = /sign in to sync on this device first/i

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
  // Registering this device was refused although the sign-in is fresh: not let in. Other
  // 401s and 403s come from Whoop, Google, the bank and so on, and say nothing about access.
  if (status === 401 && OWNER_ONLY_REFUSAL.test(message)) return 'owner-only'
  if (/sign in to sync first/i.test(message)) return 'signed-out'
  if (/reach|connection|offline|network/i.test(message)) return 'offline'
  if (/isn’t set up in this version|aren’t set up in this version/i.test(message)) return 'not-configured'
  return 'unknown'
}

/** True when an error from a server call means "this account can't use the server yet". */
export function isOwnerOnlyError(e: unknown): boolean {
  return classifyServerError(e) === 'owner-only'
}

/** The message to show for a failed server call: the calm one when it's about access, else the error's own. */
export function serverErrorMessage(e: unknown, fallback = 'Something went wrong.'): string {
  if (isOwnerOnlyError(e)) return OWNER_ONLY_MESSAGE
  return e instanceof Error && e.message ? e.message : fallback
}
