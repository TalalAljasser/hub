import { APP_NAME } from '../../config'
import { t } from '../../i18n'
import { AI_CONFIGURED, aiJson, clip } from '../../lib/ai'

/** "Suggest steps": Claude splits a task into small next steps; you pick which to add. */

export async function suggestSteps(task: { title: string; notes?: string }, existing: string[]): Promise<string[]> {
  if (!AI_CONFIGURED) throw new Error(t('Suggestions need the {app} server, which isn’t set up in this version.', { app: APP_NAME }))
  if (!navigator.onLine) throw new Error(t('You’re offline. Try again when you’re connected.'))
  const res = await aiJson<{ steps: string[] }>({
    feature: 'steps',
    data: { task: { title: clip(task.title, 300), notes: clip(task.notes ?? '', 1000), existingSteps: existing.slice(0, 30).map((s) => clip(s, 60)) } },
  })
  const have = new Set(existing.map((s) => s.toLowerCase()))
  return (Array.isArray(res?.steps) ? res.steps : [])
    .map((s) => String(s).trim().slice(0, 200))
    .filter((s) => s && !have.has(s.toLowerCase()))
    .slice(0, 10)
}
