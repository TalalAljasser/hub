import { removeWithUndo } from '../../components/Toast'
import { db, newId } from '../../db'
import { t } from '../../i18n'
import type { Goal } from '../../types'

export type GoalInput = Omit<Goal, 'id' | 'order' | 'done' | 'createdAt' | 'updatedAt'>

/** Adds a goal at the end. */
export async function createGoal(input: GoalInput): Promise<Goal> {
  const now = Date.now()
  const all = await db.goals.toArray()
  const goal: Goal = { ...input, id: newId(), done: 0, order: all.reduce((m, g) => Math.max(m, g.order), 0) + 1, createdAt: now, updatedAt: now }
  await db.goals.add(goal)
  return goal
}

export async function saveGoal(goal: Goal) {
  await db.goals.put({ ...goal, updatedAt: Date.now() })
}

export async function updateGoal(id: string, changes: Partial<Goal>) {
  await db.goals.update(id, { ...changes, updatedAt: Date.now() })
}

/**
 * Links exactly these projects/lists to a goal (TaskList.goalId), unlinking the others
 * that were linked to it. A list belongs to one goal at a time.
 */
export async function setGoalLists(goalId: string, listIds: string[]) {
  const want = new Set(listIds)
  const now = Date.now()
  await db.transaction('rw', db.lists, db.goals, async () => {
    for (const l of await db.lists.toArray()) {
      if (want.has(l.id) && l.goalId !== goalId) await db.lists.update(l.id, { goalId, updatedAt: now })
      else if (!want.has(l.id) && l.goalId === goalId) await db.lists.update(l.id, { goalId: undefined, updatedAt: now })
    }
    // Links kept on the goal itself (older data) follow the same choice.
    const g = await db.goals.get(goalId)
    if (g?.listIds?.length) await db.goals.update(goalId, { listIds: g.listIds.filter((id) => want.has(id)) })
  })
}

/** Deletes a goal, with Undo. Tasks and projects linked to it stay (and link up again on Undo). */
export async function deleteGoal(goal: Goal) {
  await removeWithUndo('goals', goal.id, t('Deleted “{title}”', { title: goal.title }))
}

/** Swaps a goal with its neighbour in the open goals' order. */
export async function moveGoal(open: Goal[], id: string, dir: -1 | 1) {
  const i = open.findIndex((g) => g.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= open.length) return
  const next = [...open]
  ;[next[i], next[j]] = [next[j], next[i]]
  const now = Date.now()
  await db.transaction('rw', db.goals, async () => {
    for (const [k, g] of next.entries()) if (g.order !== k + 1) await db.goals.update(g.id, { order: k + 1, updatedAt: now })
  })
}
