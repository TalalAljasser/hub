import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowUpDown, ChevronDown, ChevronLeft, ChevronUp, Eraser, ListTodo, Pencil, Plus, Trash2, Undo2, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { db } from '../../db'
import { removeWithUndo, toast } from '../../components/Toast'
import { Button, CheckCircle, Empty, Field, IconButton, PageHeader, Sheet, cx } from '../../components/ui'
import { t, tn } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { Checklist, ChecklistItem, ChecklistKind } from '../../types'
import { LIST_KINDS, LIST_KIND_ORDER, openWords, tickedWords } from './kinds'
import { sortItems } from './logic'
import {
  addChecklistItem,
  createChecklist,
  deleteChecklist,
  moveChecklistItem,
  renameChecklistItem,
  toggleChecklistItem,
  untickAll,
  updateChecklist,
} from './store'
import { TabSkeleton } from '../help/Loading'

const NO_ITEMS: ChecklistItem[] = []

/** The heading over a list's ticked items: "Packed · 3". */
function tickedHeading(kind: ChecklistKind, n: number): string {
  switch (kind) {
    case 'grocery':
      return t('In the basket · {n}', { n })
    case 'packing':
      return t('Packed · {n}', { n })
    case 'watch':
      return t('Watched · {n}', { n })
    case 'read':
      return t('Read · {n}', { n })
    default:
      return t('Done · {n}', { n })
  }
}

function KindIcon({ kind }: { kind: ChecklistKind }) {
  const { icon: Icon, tone } = LIST_KINDS[kind] ?? LIST_KINDS.other
  return (
    <span className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white', tone)}>
      <Icon size={18} />
    </span>
  )
}

export function ListsTab({ listId, onOpen }: { listId: string | null; onOpen: (id: string | null) => void }) {
  const lists = useLiveQuery(() => db.checklists.toArray(), [])
  const items = useLiveQuery(() => db.checklistItems.toArray(), []) ?? NO_ITEMS
  const [sheet, setSheet] = useState<Checklist | 'new' | null>(null)

  const byList = useMemo(() => {
    const m = new Map<string, ChecklistItem[]>()
    for (const i of items) m.set(i.listId, [...(m.get(i.listId) ?? []), i])
    return m
  }, [items])

  if (!lists) return <TabSkeleton />
  const sorted = [...lists].sort((a, b) => a.createdAt - b.createdAt)
  const current = listId ? sorted.find((l) => l.id === listId) : undefined

  const sheetEl = sheet && (
    <ListSheet
      list={sheet === 'new' ? null : sheet}
      itemCount={sheet === 'new' ? 0 : (byList.get(sheet.id)?.length ?? 0)}
      onClose={() => setSheet(null)}
      onCreated={(l) => onOpen(l.id)}
      onDeleted={() => onOpen(null)}
    />
  )

  if (current) {
    return (
      <>
        <ListDetail list={current} items={byList.get(current.id) ?? NO_ITEMS} onBack={() => onOpen(null)} onEdit={() => setSheet(current)} />
        {sheetEl}
      </>
    )
  }

  return (
    <div>
      <PageHeader
        subtitle={sorted.length > 0 ? tn(sorted.length, '{n} list', '{n} lists') : t('Groceries, packing, things to watch and read')}
        action={
          <Button variant="primary" size="sm" onClick={() => setSheet('new')}>
            <Plus size={15} /> {t('New list')}
          </Button>
        }
      />
      {sorted.length === 0 ? (
        <div className="card">
          <Empty icon={<ListTodo size={40} />} title={t('No lists yet')}>
            {t('Start one with a tap:')}
          </Empty>
          <div className="-mt-6 flex flex-wrap justify-center gap-2 px-4 pb-8">
            {LIST_KIND_ORDER.map((k) => {
              const info = LIST_KINDS[k]
              return (
                <Button
                  key={k}
                  size="sm"
                  onClick={async () => onOpen((await createChecklist(t(info.defaultName), k)).id)}
                >
                  <info.icon size={14} /> {t(info.defaultName)}
                </Button>
              )
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {sorted.map((l) => {
            const its = byList.get(l.id) ?? NO_ITEMS
            const open = its.filter((i) => !i.done).length
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => onOpen(l.id)}
                className="card flex min-h-28 flex-col items-start p-4 text-start transition hover:border-slate-300 active:scale-[0.99] dark:hover:border-slate-700"
              >
                <KindIcon kind={l.kind} />
                <span className="mt-3 w-full truncate font-semibold">{l.name}</span>
                <span className="text-sm text-slate-500 dark:text-slate-400">
                  {its.length === 0 ? t('Empty') : open === 0 ? t('All done ✓') : openWords(l.kind, open)}
                  {its.length > 0 && open > 0 && open < its.length && (
                    <span className="text-slate-400 dark:text-slate-500"> · {t('of {n}', { n: its.length })}</span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      )}
      {sheetEl}
    </div>
  )
}

/* ---------- One list ---------- */

function ListDetail({
  list,
  items,
  onBack,
  onEdit,
}: {
  list: Checklist
  items: ChecklistItem[]
  onBack: () => void
  onEdit: () => void
}) {
  const info = LIST_KINDS[list.kind] ?? LIST_KINDS.other
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const sorted = sortItems(items)
  const open = sorted.filter((i) => !i.done)
  const ticked = sorted.filter((i) => i.done)

  function add() {
    const value = text
    if (!value.trim()) return
    setText('')
    input.current?.focus()
    void addChecklistItem(list.id, value)
  }

  const tickedAction =
    list.kind === 'packing' ? (
      <Button size="sm" variant="ghost" onClick={() => void untickAll(list.id)}>
        <Undo2 size={14} className="rtl:-scale-x-100" /> {t('Untick all')}
      </Button>
    ) : list.kind === 'grocery' || list.kind === 'other' ? (
      <Button
        size="sm"
        variant="ghost"
        onClick={() => void removeWithUndo('checklistItems', ticked.map((i) => i.id), tn(ticked.length, 'Removed {n} item', 'Removed {n} items'))}
      >
        <Eraser size={14} /> {t('Clear ticked')}
      </Button>
    ) : null

  // Items move within their own group (open or ticked).
  const row = (item: ChecklistItem, i: number, group: ChecklistItem[]) => (
    <ItemRow key={item.id} item={item} editing={editing} canUp={i > 0} canDown={i < group.length - 1} />
  )

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={onBack} className="-ms-2">
          <ChevronLeft size={16} className="rtl:-scale-x-100" /> {t('Lists')}
        </Button>
        <span className="ms-auto" />
        {(items.length > 1 || editing) && (
          <Button size="sm" variant={editing ? 'primary' : 'ghost'} onClick={() => setEditing((v) => !v)} aria-pressed={editing}>
            <ArrowUpDown size={14} /> {editing ? t('Done') : t('Edit items')}
          </Button>
        )}
        <IconButton label={t('Rename or delete list')} onClick={onEdit}>
          <Pencil size={16} />
        </IconButton>
      </div>

      <div className="card p-3 md:p-4">
        <div className="mb-3 flex items-center gap-3 px-1">
          <KindIcon kind={list.kind} />
          <div className="min-w-0">
            <h2 className="truncate text-lg leading-tight font-semibold">{list.name}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {items.length === 0
                ? t('Empty')
                : open.length === 0
                  ? t('All done ✓')
                  : `${openWords(list.kind, open.length)}${ticked.length ? ` · ${tickedWords(list.kind, ticked.length)}` : ''}`}
            </p>
          </div>
        </div>

        <form
          className="relative"
          onSubmit={(e) => {
            e.preventDefault()
            add()
          }}
        >
          <Plus size={18} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            ref={input}
            className="field ps-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t(info.placeholder)}
            aria-label={t('Add to {list}', { list: list.name })}
            enterKeyHint="enter"
            autoComplete="off"
          />
        </form>

        {items.length === 0 ? (
          <Empty icon={<info.icon size={36} />} title={t('Nothing here yet')}>
            {t('Type above and press Enter; keep typing to add more.')}
          </Empty>
        ) : (
          <>
            <ul className="mt-2">{open.map(row)}</ul>
            {open.length === 0 && <p className="px-2 py-3 text-sm text-slate-400">{t('Everything’s ticked off.')}</p>}
            {ticked.length > 0 && (
              <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                <div className="flex min-h-8 items-center justify-between px-2">
                  <h3 className="text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{tickedHeading(list.kind, ticked.length)}</h3>
                  {tickedAction}
                </div>
                <ul>{ticked.map(row)}</ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

function ItemRow({ item, editing, canUp, canDown }: { item: ChecklistItem; editing: boolean; canUp: boolean; canDown: boolean }) {
  const [draft, setDraft] = useState(item.text)
  const [seen, setSeen] = useState(item.text)
  if (seen !== item.text) {
    setSeen(item.text)
    setDraft(item.text)
  }
  const done = !!item.done

  if (editing) {
    return (
      <li className="flex items-center gap-1 py-1">
        <input
          className="field min-w-0 flex-1 py-1.5"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => (draft.trim() && draft !== item.text ? void renameChecklistItem(item.id, draft) : setDraft(item.text))}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          aria-label={t('Item text')}
        />
        <IconButton label={t('Move up')} disabled={!canUp} onClick={() => void moveChecklistItem(item.listId, item.id, -1)} className="disabled:opacity-30">
          <ChevronUp size={18} />
        </IconButton>
        <IconButton label={t('Move down')} disabled={!canDown} onClick={() => void moveChecklistItem(item.listId, item.id, 1)} className="disabled:opacity-30">
          <ChevronDown size={18} />
        </IconButton>
        <IconButton label={t('Delete {name}', { name: item.text })} onClick={() => void removeWithUndo('checklistItems', item.id, t('Deleted “{name}”', { name: item.text }))} className="hover:text-rose-600 dark:hover:text-rose-400">
          <Trash2 size={16} />
        </IconButton>
      </li>
    )
  }

  return (
    <li className="group flex items-center gap-3 rounded-lg px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50">
      <CheckCircle checked={done} onToggle={() => void toggleChecklistItem(item)} label={done ? t('Untick {name}', { name: item.text }) : t('Tick {name}', { name: item.text })} />
      <button
        type="button"
        onClick={() => void toggleChecklistItem(item)}
        className={cx(
          'min-w-0 flex-1 py-2.5 text-start break-words',
          done && 'text-slate-400 line-through dark:text-slate-500',
        )}
      >
        {item.text}
      </button>
      <IconButton
        label={t('Delete {name}', { name: item.text })}
        onClick={() => void removeWithUndo('checklistItems', item.id, t('Deleted “{name}”', { name: item.text }))}
        className="h-8 w-8 text-slate-300 hover:text-rose-600 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100 dark:text-slate-600 dark:hover:text-rose-400"
      >
        <X size={16} />
      </IconButton>
    </li>
  )
}

/* ---------- New / edit list ---------- */

function ListSheet({
  list,
  itemCount,
  onClose,
  onCreated,
  onDeleted,
}: {
  list: Checklist | null
  itemCount: number
  onClose: () => void
  onCreated: (l: Checklist) => void
  onDeleted: () => void
}) {
  const [kind, setKind] = useState<ChecklistKind>(list?.kind ?? 'grocery')
  const [name, setName] = useState(list?.name ?? t(LIST_KINDS.grocery.defaultName))

  function pickKind(k: ChecklistKind) {
    // Keep a name the user typed; otherwise follow the kind's friendly default.
    if (!name.trim() || name === t(LIST_KINDS[kind].defaultName)) setName(t(LIST_KINDS[k].defaultName))
    setKind(k)
  }

  async function save() {
    if (!name.trim()) return
    if (list) await updateChecklist(list.id, { name: name.trim(), kind })
    else onCreated(await createChecklist(name, kind))
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={list ? t('Edit list') : t('New list')}
      footer={
        <>
          {list ? (
            <Button
              variant="danger"
              onClick={async () => {
                const message = itemCount
                  ? tn(itemCount, 'Deleted “{name}” and its {n} item', 'Deleted “{name}” and its {n} items', { name: list.name })
                  : t('Deleted “{name}”', { name: list.name })
                const undo = await deleteChecklist(list.id)
                haptic('warning')
                toast(message, { undo })
                onDeleted()
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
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
        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Kind')}</span>
          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={t('Kind')}>
            {LIST_KIND_ORDER.map((k) => {
              const info = LIST_KINDS[k]
              const on = kind === k
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => pickKind(k)}
                  className={cx(
                    'flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-xs font-medium transition',
                    on
                      ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-400 dark:bg-accent-500/15 dark:text-accent-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800',
                  )}
                >
                  <info.icon size={18} />
                  {t(info.label)}
                </button>
              )
            })}
          </div>
        </div>
        <Field label={t('Name')}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t(LIST_KINDS[kind].defaultName)} />
        </Field>
      </form>
    </Sheet>
  )
}
