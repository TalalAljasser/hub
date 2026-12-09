import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowUpDown, ChevronDown, ChevronLeft, ChevronUp, Eraser, ListTodo, Pencil, Plus, Trash2, Undo2, X } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { db } from '../../db'
import { removeWithUndo, toast } from '../../components/Toast'
import { Button, CheckCircle, Empty, Field, IconButton, PageHeader, Sheet, cx } from '../../components/ui'
import { haptic } from '../../lib/haptics'
import type { Checklist, ChecklistItem, ChecklistKind } from '../../types'
import { LIST_KINDS, LIST_KIND_ORDER } from './kinds'
import { sortItems } from './logic'
import {
  addChecklistItem,
  clearTicked,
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

const TICKED_LABEL: Record<ChecklistKind, string> = {
  grocery: 'In the basket',
  packing: 'Packed',
  watch: 'Watched',
  read: 'Read',
  other: 'Done',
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
        subtitle={sorted.length > 0 ? `${sorted.length} list${sorted.length === 1 ? '' : 's'}` : 'Groceries, packing, things to watch and read'}
        action={
          <Button variant="primary" size="sm" onClick={() => setSheet('new')}>
            <Plus size={15} /> New list
          </Button>
        }
      />
      {sorted.length === 0 ? (
        <div className="card">
          <Empty icon={<ListTodo size={40} />} title="No lists yet">
            Start one with a tap:
          </Empty>
          <div className="-mt-6 flex flex-wrap justify-center gap-2 px-4 pb-8">
            {LIST_KIND_ORDER.map((k) => {
              const info = LIST_KINDS[k]
              return (
                <Button
                  key={k}
                  size="sm"
                  onClick={async () => onOpen((await createChecklist(info.defaultName, k)).id)}
                >
                  <info.icon size={14} /> {info.defaultName}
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
            const info = LIST_KINDS[l.kind] ?? LIST_KINDS.other
            return (
              <button
                key={l.id}
                type="button"
                onClick={() => onOpen(l.id)}
                className="card flex min-h-28 flex-col items-start p-4 text-left transition hover:border-slate-300 active:scale-[0.99] dark:hover:border-slate-700"
              >
                <KindIcon kind={l.kind} />
                <span className="mt-3 w-full truncate font-semibold">{l.name}</span>
                <span className="text-sm text-slate-500 dark:text-slate-400">
                  {its.length === 0 ? 'Empty' : open === 0 ? 'All done ✓' : `${open} ${info.openWord}`}
                  {its.length > 0 && open > 0 && open < its.length && (
                    <span className="text-slate-400 dark:text-slate-500"> · of {its.length}</span>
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
  const tickedLabel = TICKED_LABEL[list.kind] ?? TICKED_LABEL.other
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
        <Undo2 size={14} /> Untick all
      </Button>
    ) : list.kind === 'grocery' || list.kind === 'other' ? (
      <Button size="sm" variant="ghost" onClick={() => void clearTicked(list.id)}>
        <Eraser size={14} /> Clear ticked
      </Button>
    ) : null

  // Items move within their own group (open or ticked).
  const row = (item: ChecklistItem, i: number, group: ChecklistItem[]) => (
    <ItemRow key={item.id} item={item} editing={editing} canUp={i > 0} canDown={i < group.length - 1} />
  )

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={onBack} className="-ml-2">
          <ChevronLeft size={16} /> Lists
        </Button>
        <span className="ml-auto" />
        {items.length > 1 && (
          <Button size="sm" variant={editing ? 'primary' : 'ghost'} onClick={() => setEditing((v) => !v)} aria-pressed={editing}>
            <ArrowUpDown size={14} /> {editing ? 'Done' : 'Edit items'}
          </Button>
        )}
        <IconButton label="Rename or delete list" onClick={onEdit}>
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
                ? 'Empty'
                : open.length === 0
                  ? 'All done ✓'
                  : `${open.length} ${info.openWord}${ticked.length ? ` · ${ticked.length} ${tickedLabel.toLowerCase()}` : ''}`}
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
          <Plus size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <input
            ref={input}
            className="field pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={info.placeholder}
            aria-label={`Add to ${list.name}`}
            enterKeyHint="enter"
            autoComplete="off"
          />
        </form>

        {items.length === 0 ? (
          <Empty icon={<info.icon size={36} />} title="Nothing here yet">
            Type above and press Enter; keep typing to add more.
          </Empty>
        ) : (
          <>
            <ul className="mt-2">{open.map(row)}</ul>
            {open.length === 0 && <p className="px-2 py-3 text-sm text-slate-400">Everything’s ticked off.</p>}
            {ticked.length > 0 && (
              <div className="mt-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                <div className="flex min-h-8 items-center justify-between px-2">
                  <h3 className="text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                    {tickedLabel} · {ticked.length}
                  </h3>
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
          aria-label="Item text"
        />
        <IconButton label="Move up" disabled={!canUp} onClick={() => void moveChecklistItem(item.listId, item.id, -1)} className="disabled:opacity-30">
          <ChevronUp size={18} />
        </IconButton>
        <IconButton label="Move down" disabled={!canDown} onClick={() => void moveChecklistItem(item.listId, item.id, 1)} className="disabled:opacity-30">
          <ChevronDown size={18} />
        </IconButton>
        <IconButton label={`Delete ${item.text}`} onClick={() => void removeWithUndo('checklistItems', item.id, `Deleted “${item.text}”`)} className="hover:text-rose-600 dark:hover:text-rose-400">
          <Trash2 size={16} />
        </IconButton>
      </li>
    )
  }

  return (
    <li className="group flex items-center gap-3 rounded-lg px-2 hover:bg-slate-50 dark:hover:bg-slate-800/50">
      <CheckCircle checked={done} onToggle={() => void toggleChecklistItem(item)} label={`${done ? 'Untick' : 'Tick'} ${item.text}`} />
      <button
        type="button"
        onClick={() => void toggleChecklistItem(item)}
        className={cx(
          'min-w-0 flex-1 py-2.5 text-left break-words',
          done && 'text-slate-400 line-through dark:text-slate-500',
        )}
      >
        {item.text}
      </button>
      <IconButton
        label={`Delete ${item.text}`}
        onClick={() => void removeWithUndo('checklistItems', item.id, `Deleted “${item.text}”`)}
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
  const [name, setName] = useState(list?.name ?? LIST_KINDS.grocery.defaultName)

  function pickKind(k: ChecklistKind) {
    // Keep a name the user typed; otherwise follow the kind's friendly default.
    if (!name.trim() || name === LIST_KINDS[kind].defaultName) setName(LIST_KINDS[k].defaultName)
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
      title={list ? 'Edit list' : 'New list'}
      footer={
        <>
          {list ? (
            <Button
              variant="danger"
              onClick={async () => {
                const what = itemCount ? ` and its ${itemCount} item${itemCount === 1 ? '' : 's'}` : ''
                const undo = await deleteChecklist(list.id)
                haptic('warning')
                toast(`Deleted “${list.name}”${what}`, { undo })
                onDeleted()
                onClose()
              }}
            >
              <Trash2 size={16} /> Delete
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={() => void save()} disabled={!name.trim()}>
            {list ? 'Save' : 'Create'}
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
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Kind</span>
          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Kind">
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
                    'flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[11px] font-medium transition',
                    on
                      ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-400 dark:bg-accent-500/15 dark:text-accent-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800',
                  )}
                >
                  <info.icon size={18} />
                  {info.label}
                </button>
              )
            })}
          </div>
        </div>
        <Field label="Name">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={LIST_KINDS[kind].defaultName} />
        </Field>
      </form>
    </Sheet>
  )
}
