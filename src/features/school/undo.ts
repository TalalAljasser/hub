import { toast } from '../../components/Toast'
import { db } from '../../db'
import { haptic } from '../../lib/haptics'

/**
 * Like removeWithUndo, for things spread over several tables (an exam and its revision
 * sessions, a habit and its history): deletes them together, and Undo puts them all back.
 */
export async function removeGroupWithUndo(groups: { table: string; ids: string[] }[], text: string): Promise<void> {
  const tables = groups.map((g) => db.table(g.table))
  const saved = await db.transaction('rw', tables, async () => {
    const out: { table: string; rows: object[] }[] = []
    for (const g of groups) {
      if (!g.ids.length) continue
      const t = db.table(g.table)
      out.push({ table: g.table, rows: (await t.bulkGet(g.ids)).filter((r): r is object => !!r) })
      await t.bulkDelete(g.ids)
    }
    return out
  })
  haptic('warning')
  toast(text, {
    undo: () =>
      db.transaction('rw', tables, async () => {
        for (const s of saved) await db.table(s.table).bulkPut(s.rows)
      }),
  })
}
