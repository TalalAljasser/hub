/**
 * Private ids (Dexie Cloud).
 *
 * Everyone's synced rows live in one Dexie Cloud database, so a row's id has to be unique
 * across all its users. Random ids are; ids made from a name ('profile') or a date
 * ('j-2026-12-10') aren't: whoever saved one first would own it, and everyone else's saves
 * to it would be turned away. An id that starts with '#' is private: Dexie Cloud keeps it
 * under the signed-in user (as '#j-2026-12-10:<user id>' on the server; devices only ever
 * see '#j-2026-12-10'), so everyone has their own. Private rows are never shared.
 *
 * Rows saved before private ids still have their old ids until moveToPrivateIds() in db.ts moves
 * them; until then, getOwn() there finds a row by either id.
 */

/** The private form of an id ('profile' → '#profile'). Already private ids stay as they are. */
export function privateId(id: string): string {
  return id.startsWith('#') ? id : `#${id}`
}

/** The id as it was before private ids ('#profile' → 'profile'). */
export function oldId(id: string): string {
  return id.startsWith('#') ? id.slice(1) : id
}

/**
 * Tables whose ids are made from a name or a date, and how those ids started before they were private.
 * Random ids (crypto.randomUUID, or 32 hex characters) never start like these.
 */
export const OLD_ID_PREFIXES = {
  // Every setting: 'profile', 'money', 'reminders', 'hub-streak', 'whoop-days'…
  prefs: '',
  journal: 'j-',
  prayerLogs: 'p-',
  water: 'w-',
  healthDays: 'hd-',
  reviews: 'rv-',
  fasts: 'f-',
  quranLogs: 'q-',
  // Google Calendar events: everyone who shows a shared calendar (UK holidays…) gets the same ids.
  events: 'gcal-',
  // Statement rows: a hash of date, amount, description and currency, the same for anyone.
  expenses: 'imp-',
} as const

export type PrivateTable = keyof typeof OLD_ID_PREFIXES

export function isPrivateTable(table: string): table is PrivateTable {
  return Object.hasOwn(OLD_ID_PREFIXES, table)
}

/** Whether a row in this table still has an old id that should be private. */
export function hasOldId(table: string, id: unknown): id is string {
  return isPrivateTable(table) && typeof id === 'string' && !id.startsWith('#') && id.startsWith(OLD_ID_PREFIXES[table])
}

type Row = { id: string } & Record<string, unknown>

/** Without Dexie Cloud's bookkeeping, so the row belongs to whoever is signed in when it's saved. */
export function withoutSync<T extends object>(row: T): T {
  const { owner: _o, realmId: _r, $ts: _t, ...rest } = row as T & { owner?: unknown; realmId?: unknown; $ts?: unknown }
  return rest as T
}

function isPlain(v: unknown): v is Record<string, unknown> {
  if (!v || typeof v !== 'object') return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

/** `top` laid over `base`; objects inside both are merged the same way, anything else is top's. */
function layer(base: Record<string, unknown>, top: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base }
  for (const [k, v] of Object.entries(top)) out[k] = isPlain(out[k]) && isPlain(v) ? layer(out[k], v) : v
  return out
}

/**
 * One row from two copies of it (the old id's and the private one's): the newer copy (by
 * updatedAt; the private one when that doesn't tell) wins, and anything only the other has is
 * kept, inside objects too (a setting's fields, a day's prayer marks). Has the private id.
 *
 * Two journal entries for one day that were started separately (one written on a device still
 * on the old version, which couldn't see the moved entry and began a new one) keep both texts,
 * the earlier first, rather than the newer replacing the other.
 */
export function mergeCopies<T extends object>(old: T, mine: T): T {
  const a = old as unknown as Row
  const b = mine as unknown as Row
  const at = (r: Row) => (typeof r.updatedAt === 'number' ? r.updatedAt : 0)
  const [base, top] = at(a) > at(b) ? [b, a] : [a, b]
  const merged = layer(withoutSync(base), withoutSync(top))
  const text = oldId(String(b.id ?? a.id)).startsWith(OLD_ID_PREFIXES.journal) ? bothTexts(a, b) : undefined
  // Joined: the entry dates from the first one, so a later edit of either copy still counts as separate.
  const joined = text !== undefined ? { text, createdAt: Math.min(Number(a.createdAt), Number(b.createdAt)) } : {}
  return { ...merged, ...joined, id: privateId(String(b.id ?? a.id)) } as unknown as T
}

/** A journal day's text from both copies, when they were created separately (different createdAt) and say different things. */
function bothTexts(a: Row, b: Row): string | undefined {
  if (typeof a.text !== 'string' || typeof b.text !== 'string') return undefined
  if (typeof a.createdAt !== 'number' || typeof b.createdAt !== 'number' || a.createdAt === b.createdAt) return undefined
  const [first, second] = a.createdAt < b.createdAt ? [a.text.trim(), b.text.trim()] : [b.text.trim(), a.text.trim()]
  if (!first || second.includes(first)) return second
  if (!second || first.includes(second)) return first
  return `${first}\n\n${second}`
}

/**
 * Rows (from a backup, say) with private ids where this table needs them. Two copies of one
 * row (its old id and its private one) become one, as mergeCopies.
 */
export function toPrivateRows<T extends object>(table: string, rows: T[]): T[] {
  if (!isPrivateTable(table)) return rows
  const out = new Map<unknown, T>()
  const loose: T[] = []
  for (const row of rows) {
    const id = (row as { id?: unknown }).id
    if (typeof id !== 'string') {
      loose.push(row)
      continue
    }
    const moved = hasOldId(table, id)
    const next = moved ? ({ ...row, id: privateId(id) } as T) : row
    const key = moved ? privateId(id) : id
    const there = out.get(key)
    out.set(key, there ? (moved ? mergeCopies(next, there) : mergeCopies(there, next)) : next)
  }
  return [...out.values(), ...loose]
}
