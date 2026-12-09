import { DEFAULT_MAIL, type MailPrefs } from '../../lib/mail'
import { getPref, setPref } from '../../lib/prefs'
import type { Profile } from '../../lib/profile'
import type { Place } from './places'

/** Saves the name, and keeps Mail's "Sign emails as" in step when it was the same (or empty). */
export async function saveName(name: string, before: string): Promise<void> {
  const clean = name.trim()
  const mail = await getPref<MailPrefs>('mail', DEFAULT_MAIL)
  await setPref<Profile>('profile', { name: clean })
  if (!mail.signName || mail.signName === before) await setPref<MailPrefs>('mail', { signName: clean })
}

/** The profile's home as a place; null when no city is set. */
export function homeOf(p: Profile): Place | null {
  if (!p.city) return null
  return { name: p.city, country: p.country, lat: p.lat ?? NaN, lng: p.lng ?? NaN, timezone: p.timezone }
}

/** The home with coordinates, or null (an exact-location lookup can only use one with them). */
export function locatedHome(p: Profile): Place | null {
  const h = homeOf(p)
  return h && Number.isFinite(h.lat) && Number.isFinite(h.lng) ? h : null
}
