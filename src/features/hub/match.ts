import { fold } from '../../lib/fold'

/* How search compares and ranks. `q` is already folded: fold(typed.trim()). */

/** Folded on both sides, so hamza, vowel marks, accents and capitals don't have to match. */
export function matches(q: string, ...fields: (string | undefined)[]): boolean {
  return fields.some((f) => f && fold(f).includes(q))
}

/** Titles that start with the query first, otherwise in the order found; cut only after ranking. */
export function bestMatches<T extends { title: string }>(found: T[], q: string, max: number): T[] {
  return found
    .map((r) => ({ r, late: fold(r.title).startsWith(q) ? 0 : 1 }))
    .sort((a, b) => a.late - b.late)
    .slice(0, max)
    .map((x) => x.r)
}
