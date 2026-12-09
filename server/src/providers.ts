/**
 * Which connections (Gmail, Outlook, Google Calendar, Whoop, the bank link) each user may
 * start. A connection is open to everyone once it's listed in PUBLIC_PROVIDERS (each needs
 * its provider's approval for public use first); until then only the owner and testers
 * (TESTER_SUBS_SHA256) can connect it. Someone already connected keeps using it.
 */
import { isTester } from './users'
import { HttpError, listVar, type Env } from './util'

export const PROVIDER_IDS = ['gmail', 'outlook', 'gcal', 'whoop', 'bank'] as const
export type ProviderId = (typeof PROVIDER_IDS)[number]

/** Whether this user may connect `p` (whether the server has it set up is separate). */
export function providerOpen(env: Env, p: ProviderId): boolean {
  return isTester(env) || listVar(env.PUBLIC_PROVIDERS).includes(p)
}

/** Refuses to start connecting `p` for someone it isn't open to. */
export function requireProvider(env: Env, p: ProviderId): void {
  if (!providerOpen(env, p)) throw new HttpError(403, 'This connection is coming soon.', 'provider_unavailable')
}
