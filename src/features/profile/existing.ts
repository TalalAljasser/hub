import type { Profile } from '../../lib/profile'
import { detectMusicService } from '../connect/music'

/**
 * Hub before profiles existed: those installs already have data and shouldn't be sent
 * through first-run setup. These plain functions decide that and work out a profile
 * from what's already there; existingDb.ts reads the database for them.
 */

export interface InstallSnapshot {
  /** Rows in each data table (tasks, events, expenses…); synced settings not included. */
  counts: Record<string, number>
  /** Synced settings saved, e.g. 'money', 'mail' ('profile' is ignored). */
  prefs: string[]
  /** Per-device settings saved, e.g. 'lock', 'prayer'. */
  kv: string[]
  /**
   * The saved profile's `onboarded` flag, if there's a profile. False means first-run
   * setup has started (here, or on another device of this account).
   */
  onboarded?: boolean
  /**
   * This device has been set up before (it remembers even after signing out or erasing
   * everything, which keep the device's own settings such as the lock and location).
   */
  setUpBefore?: boolean
}

/**
 * Per-device keys Hub writes by itself, without anyone using it (caches, flags), so
 * they say nothing about whether someone has used Hub here.
 */
const AUTOMATIC_KV = [
  /^weather$/,
  /^auto-located$/,
  /^whoop-cache$/,
  /^whoop-history$/,
  /^mail-status$/,
  /^mail-inbox:/,
  /^mail-triage$/,
  /^mail-insight$/,
  // The reminder registration: any signed-in screen that asks the server makes one.
  /^push$/,
  /^push-once$/,
  /^onboarding/,
  /^rain-forecast$/,
  /^fx-rates$/,
  /^ai-brief$/,
  /^gcal-status$/,
  /^gh:/,
  /^mosques$/,
]

/** Synced settings Hub saves by itself as soon as the hub opens (the streak), or for setup. */
const AUTOMATIC_PREFS = [/^profile$/, /^hub-streak$/, /^whoop-days$/]

/**
 * Whether this is an install from before profiles, to fill in and let through without
 * setup. Never once setup has started (what setup saves would look like an old install),
 * nor on a device that has been set up before: its profile is gone because it was signed
 * out or erased, so whoever uses it now is starting again.
 */
export function isExistingInstall(s: InstallSnapshot): boolean {
  if (s.onboarded === false || s.setUpBefore) return false
  if (Object.values(s.counts).some((n) => n > 0)) return true
  if (s.prefs.some((id) => !AUTOMATIC_PREFS.some((re) => re.test(id)))) return true
  return s.kv.some((key) => !AUTOMATIC_KV.some((re) => re.test(key)))
}

/** What's already in Hub that tells us about the person. */
export interface ExistingClues {
  /** Mail's "Sign emails as" */
  signName?: string
  /** This device's prayer location */
  prayer?: { lat?: number; lng?: number; place?: string }
  playlistUrls?: string[]
  /** From the Whoop cache, when there is one */
  whoopConnected?: boolean
  /** Days imported from Apple Health */
  appleHealthDays?: number
}

/** A profile worked out from an existing install. Only what's known is returned. */
export function profileFromExisting(c: ExistingClues): Partial<Profile> {
  const out: Partial<Profile> = {}
  const name = c.signName?.trim().split(/\s+/)[0]
  if (name) out.name = name
  const place = c.prayer?.place?.trim()
  if (place && !/^my location$/i.test(place)) out.city = place
  if (typeof c.prayer?.lat === 'number' && typeof c.prayer.lng === 'number') {
    out.lat = c.prayer.lat
    out.lng = c.prayer.lng
  }
  const music = c.playlistUrls?.map(detectMusicService).find(Boolean)
  if (music) out.music = music
  if (typeof c.whoopConnected === 'boolean') out.whoop = c.whoopConnected
  if ((c.appleHealthDays ?? 0) > 0) out.appleHealth = true
  return out
}

/**
 * The change to save: fills in only what isn't saved yet (another device may already
 * have set it) and marks setup as done.
 */
export function seedPatch(saved: Partial<Profile> | undefined, found: Partial<Profile>): Partial<Profile> {
  const patch: Partial<Profile> = { onboarded: true }
  for (const [k, v] of Object.entries(found) as [keyof Profile, Profile[keyof Profile]][]) {
    if (v === undefined || v === '') continue
    if (saved && saved[k] !== undefined && saved[k] !== '') continue
    ;(patch as Record<string, unknown>)[k] = v
  }
  return patch
}
