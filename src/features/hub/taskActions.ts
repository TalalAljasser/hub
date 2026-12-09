import { db } from '../../db'
import { toast } from '../../components/Toast'
import { t } from '../../i18n'
import { toggleTask } from '../../store'
import type { Task } from '../../types'

/** Ticks (or unticks) a task from the hub, with Undo putting it back exactly as it was. */
export async function tickTask(task: Task): Promise<void> {
  const before = await db.tasks.get(task.id)
  await toggleTask(task)
  if (!before) return
  const title = task.title.length > 40 ? `${task.title.slice(0, 39)}…` : task.title
  toast(task.done ? t('“{title}” is open again', { title }) : t('Done: {title}', { title }), {
    undo: () => db.tasks.put(before).then(() => undefined),
  })
}
