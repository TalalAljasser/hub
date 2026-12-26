import { Archive, Link as LinkIcon, Plus, Trash2, Undo2, X } from 'lucide-react'
import { useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, ColorPicker, Field, Segmented, Sheet } from '../../components/ui'
import { t } from '../../i18n'
import { asColor } from '../../lib/colors'
import { haptic } from '../../lib/haptics'
import { createList, deleteList, updateList } from '../../store'
import type { ColorName, TaskList } from '../../types'
import { GoalSelect } from '../goals/GoalSelect'
import { cleanUrl } from './logic'

type Kind = 'list' | 'project'

/**
 * New or edit a list or project. A project is a list with a description, a due date,
 * links (GitHub repositories show their latest activity) and a progress bar.
 */
export function ListSheet({
  list,
  kind: startKind = 'list',
  onClose,
  onCreated,
  onSaved,
  onDeleted,
}: {
  list: TaskList | null
  kind?: Kind
  onClose: () => void
  onCreated?: (l: TaskList) => void
  onSaved?: (l: TaskList) => void
  onDeleted?: () => void
}) {
  const [name, setName] = useState(list?.name ?? '')
  const [color, setColor] = useState<ColorName>(asColor(list?.color))
  const [kind, setKind] = useState<Kind>(list ? (list.kind ?? 'list') : startKind)
  const [description, setDescription] = useState(list?.description ?? '')
  const [due, setDue] = useState(list?.due ?? '')
  const [links, setLinks] = useState<{ label: string; url: string }[]>(list?.links?.length ? list.links : [])
  const [goalId, setGoalId] = useState(list?.goalId)
  const [error, setError] = useState('')
  const isProject = kind === 'project'

  async function save() {
    if (!name.trim()) return
    const clean: { label: string; url: string }[] = []
    for (const l of links) {
      if (!l.url.trim() && !l.label.trim()) continue
      const url = cleanUrl(l.url)
      if (!url) {
        setError(t('“{link}” isn’t a web link.', { link: l.url || l.label }))
        return
      }
      clean.push({ label: l.label.trim() || new URL(url).hostname.replace(/^www\./, ''), url })
    }
    const fields: Partial<TaskList> = isProject
      ? { kind: 'project', description: description.trim() || undefined, due: due || undefined, links: clean.length ? clean : undefined, goalId }
      : { kind: undefined, description: undefined, due: undefined, links: undefined, goalId, archived: undefined }
    if (list) {
      await updateList(list.id, { name: name.trim(), color, ...fields })
      onSaved?.({ ...list, name: name.trim(), color, ...fields })
    } else {
      const extra = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Partial<TaskList>
      onCreated?.(await createList(name, color, extra))
    }
    haptic()
    onClose()
  }

  async function archive(on: boolean) {
    if (!list) return
    await updateList(list.id, { archived: on ? 1 : undefined })
    haptic()
    toast(on ? t('Archived “{name}”', { name: list.name }) : t('“{name}” is back in Projects', { name: list.name }), on ? { undo: () => updateList(list.id, { archived: undefined }) } : {})
    onClose()
  }

  const setLink = (i: number, patch: Partial<{ label: string; url: string }>) => {
    setError('')
    setLinks((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={list ? (isProject ? t('Edit project') : t('Edit list')) : isProject ? t('New project') : t('New list')}
      footer={
        <>
          {list ? (
            <div className="flex gap-1">
              <Button
                variant="danger"
                onClick={async () => {
                  await deleteList(list.id)
                  onDeleted?.()
                  onClose()
                }}
              >
                <Trash2 size={16} /> {t('Delete')}
              </Button>
              {isProject && list.kind === 'project' && (
                <Button variant="ghost" onClick={() => void archive(!list.archived)}>
                  {list.archived ? <Undo2 size={16} /> : <Archive size={16} />} {list.archived ? t('Unarchive') : t('Archive')}
                </Button>
              )}
            </div>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={() => void save()} disabled={!name.trim()}>
            {list ? t('Save') : t('Create')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Segmented
          value={kind}
          onChange={setKind}
          options={[
            { value: 'list', label: t('List') },
            { value: 'project', label: t('Project') },
          ]}
        />
        <Field label={t('Name')}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!list} placeholder={isProject ? t('e.g. Portfolio website') : t('e.g. Shopping')} />
        </Field>
        <Field label={t('Colour')}>
          <ColorPicker value={color} onChange={setColor} />
        </Field>
        {isProject && (
          <>
            <Field label={t('What it’s about')}>
              <textarea className="field min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t('The aim, the next milestone, notes…')} />
            </Field>
            <Field label={t('Due date')}>
              <input type="date" className="field" value={due} onChange={(e) => setDue(e.target.value)} />
            </Field>
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Links')}</span>
              <div className="space-y-2">
                {links.map((l, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input className="field w-[34%] shrink-0" value={l.label} onChange={(e) => setLink(i, { label: e.target.value })} placeholder={t('Label')} aria-label={t('Link label')} />
                    <input
                      className="field min-w-0 flex-1"
                      value={l.url}
                      onChange={(e) => setLink(i, { url: e.target.value })}
                      placeholder="https://…"
                      inputMode="url"
                      autoCapitalize="off"
                      aria-label={t('Link address')}
                    />
                    <button type="button" className="shrink-0 rounded p-1 text-slate-400 hover:text-rose-600" aria-label={t('Remove link')} onClick={() => setLinks((ls) => ls.filter((_, j) => j !== i))}>
                      <X size={16} />
                    </button>
                  </div>
                ))}
                <Button size="sm" onClick={() => setLinks((ls) => [...ls, { label: '', url: '' }])}>
                  <Plus size={14} /> {t('Add a link')}
                </Button>
                <p className="flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
                  <LinkIcon size={12} /> {t('A public GitHub repository shows its latest activity.')}
                </p>
                {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
              </div>
            </div>
          </>
        )}
        <GoalSelect value={goalId} onChange={setGoalId} />
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}
