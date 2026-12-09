import { useLiveQuery } from 'dexie-react-hooks'
import { removeWithUndo } from '../../components/Toast'
import { db, newId } from '../../db'
import { t } from '../../i18n'
import { cleanDraft, type Application, type ApplicationDraft } from './applications'

/** Every application; undefined while loading. */
export function useApplications(): Application[] | undefined {
  return useLiveQuery(() => db.applications.toArray(), [])
}

/** Saves a new application (id null) or changes one; returns its id. */
export async function saveApplication(id: string | null, draft: ApplicationDraft): Promise<string> {
  const now = Date.now()
  const clean = cleanDraft(draft)
  if (id) {
    const cur = await db.applications.get(id)
    if (cur) {
      // Spread the stored row so sync bookkeeping stays; fields cleared in the form go.
      const next: Application = { ...cur, ...clean, updatedAt: now }
      for (const k of ['programme', 'via', 'deadline', 'decisionDate', 'notes'] as const) if (!(k in clean)) delete next[k]
      await db.applications.put(next)
      return id
    }
  }
  const row: Application = { ...clean, id: newId(), createdAt: now, updatedAt: now }
  await db.applications.add(row)
  return row.id
}

/** Deletes one, with Undo. */
export function removeApplication(a: Pick<Application, 'id' | 'name'>): Promise<void> {
  return removeWithUndo('applications', a.id, t('“{name}” deleted', { name: a.name }))
}
