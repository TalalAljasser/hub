import { db } from '../../db'
import { AI_CONFIGURED, aiJson, dataBlock } from '../../lib/ai'
import { DEFAULT_MONEY_PREFS, getPref, setPref, type MoneyPrefs } from '../../lib/prefs'
import type { Expense } from '../../types'
import { OTHER, findCategory } from './categories'
import {
  CATEGORY_SYSTEM,
  MERCHANTS_PREF,
  batches,
  categorySchema,
  merchantKey,
  spendingCategories,
  unknownMerchants,
  type MerchantCache,
} from './merchants'

/**
 * Claude files imported payments (Apple Pay taps, statements, the bank link) by shop,
 * asking once per shop; the answer is remembered so the next Tesco is filed straight
 * away. Whatever you change by hand is remembered too, and always wins.
 */

export function getMerchants(): Promise<MerchantCache> {
  return getPref<MerchantCache>(MERCHANTS_PREF, {})
}

/** You filed this shop under `category`: remember it (over anything Claude said). */
export async function learnCategory(texts: (string | undefined)[], category: string): Promise<void> {
  const patch: MerchantCache = {}
  for (const t of texts) {
    const key = t ? merchantKey(t) : ''
    if (key) patch[key] = { c: category, user: 1 }
  }
  if (Object.keys(patch).length) await setPref<MerchantCache>(MERCHANTS_PREF, patch)
}

/** Can Claude be asked right now (set up, online, signed in)? */
export function aiReady(): boolean {
  return AI_CONFIGURED && navigator.onLine && !!db.cloud.currentUser.value?.isLoggedIn
}

/**
 * Asks Claude about shops not known yet (batched) and remembers the answers, never
 * replacing one you chose. `again`: shop keys to ask about even if Claude answered
 * before. Returns the whole cache afterwards.
 */
export async function askAboutMerchants(texts: string[], categories: string[], again: Set<string> = new Set()): Promise<MerchantCache> {
  const allowed = spendingCategories(categories)
  let cache = await getMerchants()
  const known = Object.fromEntries(Object.entries(cache).filter(([k, v]) => v.user || !again.has(k)))
  const unknown = unknownMerchants(texts, known)
  if (!unknown.length || !allowed.length) return cache
  for (const batch of batches(unknown, 40)) {
    const res = await aiJson<{ items: { id: number; category: string }[] }>({
      system: CATEGORY_SYSTEM,
      prompt: [
        'Allowed categories:',
        dataBlock('categories', allowed),
        'Merchants to file (id and text):',
        dataBlock('merchants', batch.map((m, i) => ({ id: i + 1, text: m.text }))),
      ].join('\n'),
      schema: categorySchema(allowed),
      maxTokens: 4000,
    })
    const patch: MerchantCache = {}
    for (const item of res.items ?? []) {
      const m = batch[item.id - 1]
      const c = findCategory(item.category, allowed)
      if (m && c) patch[m.key] = { c }
    }
    // Something you chose in the meantime stays yours.
    cache = await getMerchants()
    for (const k of Object.keys(patch)) if (cache[k]?.user) delete patch[k]
    if (Object.keys(patch).length) await setPref<MerchantCache>(MERCHANTS_PREF, patch)
    cache = { ...cache, ...patch }
  }
  return cache
}

/** Files these expenses by their remembered shop; only ones nobody has touched since (`untouched`). Returns how many moved. */
async function applyToExpenses(ids: string[], cache: MerchantCache, categories: string[], untouched: (e: Expense) => boolean): Promise<number> {
  const now = Date.now()
  return db.transaction('rw', db.expenses, async () => {
    const rows = (await db.expenses.bulkGet(ids)).filter((e): e is Expense => !!e)
    const changes: { key: string; changes: Partial<Expense> }[] = []
    for (const e of rows) {
      if (!untouched(e) || !e.note) continue
      const hit = cache[merchantKey(e.note)]
      const c = hit && findCategory(hit.c, categories)
      if (c && c !== e.category) changes.push({ key: e.id, changes: { category: c, updatedAt: now } })
    }
    if (changes.length) await db.expenses.bulkUpdate(changes)
    return changes.length
  })
}

let queue: Promise<unknown> = Promise.resolve()

/**
 * After an import: files the new rows of shops Claude hasn't seen yet. Runs in the
 * background, one batch after another; never throws (it's just a nicer category).
 */
export function categoriseInBackground(ids: string[]): void {
  if (!ids.length || !aiReady()) return
  queue = queue
    .then(async () => {
      const rows = (await db.expenses.bulkGet(ids)).filter((e): e is Expense => !!e && !!e.note)
      if (!rows.length) return
      const { categories } = await getPref<MoneyPrefs>('money', DEFAULT_MONEY_PREFS)
      const imported = new Map(rows.map((e) => [e.id, e.category]))
      const cache = await askAboutMerchants(
        rows.map((e) => e.note!),
        categories,
      )
      // Only rows still exactly as imported: a category you picked meanwhile stays.
      await applyToExpenses([...imported.keys()], cache, categories, (e) => e.updatedAt === e.createdAt && e.category === imported.get(e.id))
    })
    .catch((e: unknown) => console.warn('AI categories:', e))
}

/**
 * "Sort with AI": imported expenses still in Other get a better category, from what's
 * remembered or from Claude. Returns how many moved. Throws with a message fit to show.
 */
export async function sortOthers(expenses: Expense[]): Promise<number> {
  const { categories } = await getPref<MoneyPrefs>('money', DEFAULT_MONEY_PREFS)
  const other = findCategory(OTHER, categories) ?? OTHER
  const rows = expenses.filter((e) => e.source === 'import' && e.category === other && !!e.note && !e.excluded)
  if (!rows.length) return 0
  const before = await getMerchants()
  // Shops Claude put in Other before are asked again; ones you filed yourself never are.
  const again = new Set(
    rows
      .map((e) => merchantKey(e.note!))
      .filter((k) => {
        const hit = before[k]
        return hit && !hit.user && findCategory(hit.c, categories) === other
      }),
  )
  const cache = await askAboutMerchants(
    rows.map((e) => e.note!),
    categories,
    again,
  )
  return applyToExpenses(
    rows.map((e) => e.id),
    cache,
    categories,
    (e) => e.category === other,
  )
}
