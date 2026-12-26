import { SOFT } from '../../lib/colors'
import { COLORS } from '../../types'

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  // Whole characters: an emoji is two code units, and half of one shows as a broken box.
  const first = (s: string) => Array.from(s)[0] ?? ''
  return (first(parts[0] ?? '') + (parts.length > 1 ? first(parts[parts.length - 1]) : '')).toUpperCase() || '?'
}

/** A soft colour that stays the same for a name. */
export function avatarTone(name: string): string {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return SOFT[COLORS[h % COLORS.length]]
}
