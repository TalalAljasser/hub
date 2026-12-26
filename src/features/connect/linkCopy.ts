/**
 * The secret link this device saved (Siri, Apple Health), or '' when it isn't the current
 * one: turned off, or replaced on another device (the synced `made` then differs).
 * A setting without `made` is from an older version and counts as current.
 */
export function currentLink(copy: { url?: string; made?: number }, pref: { on: boolean; made?: number }): string {
  if (!pref.on || (pref.made !== undefined && pref.made !== copy.made)) return ''
  return copy.url ?? ''
}
