import { db } from '../../db'
import { toast } from '../../components/Toast'
import { toggleTask } from '../../store'
import type { Task } from '../../types'

/** Ticks (or unticks) a task from the hub, with Undo putting it back exactly as it was. */
export async function tickTask(t: Task): Promise<void> {
  const before = await db.tasks.get(t.id)
  await toggleTask(t)
  if (!before) return
  const title = t.title.length > 40 ? `${t.title.slice(0, 39)}…` : t.title
  toast(t.done ? `“${title}” is open again` : `Done: ${title}`, {
    undo: () => db.tasks.put(before).then(() => undefined),
  })
}
