import { db } from '../../db'
import { toast } from '../../components/Toast'
import { t } from '../../i18n'
import { completeTask, reopenTask } from '../../store'
import type { Task } from '../../types'

/** Ticks (or unticks) a task from the hub, with Undo putting it back exactly as it was. */
export async function tickTask(task: Task): Promise<void> {
  const before = await db.tasks.get(task.id)
  if (!before) return
  let undo: () => Promise<void> = () => db.tasks.put(before).then(() => undefined)
  if (task.done) await reopenTask(task)
  // completeTask's undo also re-ticks the steps a repeating task started fresh.
  else ({ undo } = await completeTask(task))
  const title = task.title.length > 40 ? `${task.title.slice(0, 39)}…` : task.title
  toast(task.done ? t('“{title}” is open again', { title }) : t('Done: {title}', { title }), { undo })
}
