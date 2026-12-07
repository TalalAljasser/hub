import { CheckCheck, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState, type ReactNode } from 'react'
import { db } from '../db'
import { QuickAddTask, TaskEditor, TaskRow, useLists } from '../components/tasks'
import { Button, ColorPicker, Empty, Field, PageHeader, Sheet, cx } from '../components/ui'
import { asColor, DOT } from '../lib/colors'
import { relativeDay, todayKey } from '../lib/dates'
import { clearCompleted, createList, deleteList, sortTasks, updateList } from '../store'
import type { ColorName, Task, TaskList } from '../types'

const NO_TASKS: Task[] = []

type View = 'today' | 'upcoming' | 'all' | 'done' | `list:${string}`

export function TasksPage() {
  const lists = useLists()
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? NO_TASKS
  const [view, setView] = useState<View>('today')
  const [editing, setEditing] = useState<Task | null>(null)
  const [listSheet, setListSheet] = useState<TaskList | 'new' | null>(null)
  const today = todayKey()

  const open = useMemo(() => sortTasks(tasks.filter((t) => !t.done)), [tasks])
  const counts = {
    today: open.filter((t) => t.due && t.due <= today).length,
    upcoming: open.filter((t) => t.due && t.due > today).length,
    all: open.length,
  }

  const activeList = view.startsWith('list:') ? lists.find((l) => `list:${l.id}` === view) : undefined

  let body: ReactNode
  const row = (t: Task) => <TaskRow key={t.id} task={t} lists={lists} onOpen={setEditing} />

  if (view === 'today') {
    const overdue = open.filter((t) => t.due && t.due < today)
    const due = open.filter((t) => t.due === today)
    body =
      overdue.length + due.length === 0 ? (
        <Empty icon={<CheckCheck size={40} />} title="Nothing due today">
          Add something above, or enjoy the free time.
        </Empty>
      ) : (
        <>
          {overdue.length > 0 && <Group title="Overdue" tone="danger">{overdue.map(row)}</Group>}
          {due.length > 0 && <Group title="Today">{due.map(row)}</Group>}
        </>
      )
  } else if (view === 'upcoming') {
    const future = open.filter((t) => t.due && t.due > today)
    const byDay = new Map<string, Task[]>()
    for (const t of future) byDay.set(t.due!, [...(byDay.get(t.due!) ?? []), t])
    body =
      future.length === 0 ? (
        <Empty icon={<ListChecks size={40} />} title="Nothing scheduled ahead" />
      ) : (
        [...byDay.entries()].map(([day, ts]) => (
          <Group key={day} title={relativeDay(day)}>
            {ts.map(row)}
          </Group>
        ))
      )
  } else if (view === 'done') {
    const done = tasks.filter((t) => t.done).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
    body =
      done.length === 0 ? (
        <Empty icon={<CheckCheck size={40} />} title="No completed tasks yet" />
      ) : (
        <>
          <div className="mb-2 flex justify-end">
            <Button
              size="sm"
              variant="danger"
              onClick={() => confirm(`Delete ${done.length} completed task(s)?`) && clearCompleted()}
            >
              <Trash2 size={14} /> Clear completed
            </Button>
          </div>
          <ul>{done.map(row)}</ul>
        </>
      )
  } else {
    const subset = activeList ? open.filter((t) => t.listId === activeList.id) : open
    const groups: [string, Task[], 'danger' | undefined][] = [
      ['Overdue', subset.filter((t) => t.due && t.due < today), 'danger'],
      ['Today', subset.filter((t) => t.due === today), undefined],
      ['Upcoming', subset.filter((t) => t.due && t.due > today), undefined],
      ['No date', subset.filter((t) => !t.due), undefined],
    ]
    body =
      subset.length === 0 ? (
        <Empty icon={<ListChecks size={40} />} title={activeList ? `${activeList.name} is empty` : 'No open tasks'} />
      ) : (
        groups
          .filter(([, ts]) => ts.length > 0)
          .map(([title, ts, tone]) => (
            <Group key={title} title={title} tone={tone}>
              {ts.map(row)}
            </Group>
          ))
      )
  }

  return (
    <div>
      <PageHeader
        title={activeList ? activeList.name : 'Tasks'}
        subtitle={activeList ? `#${activeList.name}` : `${counts.today} due today · ${counts.all} open`}
        action={
          activeList && (
            <Button size="sm" variant="ghost" onClick={() => setListSheet(activeList)}>
              <Pencil size={14} /> Edit list
            </Button>
          )
        }
      />

      <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        <Tab active={view === 'today'} onClick={() => setView('today')} count={counts.today}>
          Today
        </Tab>
        <Tab active={view === 'upcoming'} onClick={() => setView('upcoming')} count={counts.upcoming}>
          Upcoming
        </Tab>
        <Tab active={view === 'all'} onClick={() => setView('all')} count={counts.all}>
          All
        </Tab>
        <Tab active={view === 'done'} onClick={() => setView('done')}>
          Done
        </Tab>
        <span className="mx-1 w-px shrink-0 self-stretch bg-slate-200 dark:bg-slate-800" />
        {lists.map((l) => (
          <Tab
            key={l.id}
            active={view === `list:${l.id}`}
            onClick={() => setView(`list:${l.id}`)}
            count={open.filter((t) => t.listId === l.id).length}
          >
            <span className={cx('h-2 w-2 rounded-full', DOT[asColor(l.color)])} />
            {l.name}
          </Tab>
        ))}
        <Tab active={false} onClick={() => setListSheet('new')}>
          <Plus size={14} /> List
        </Tab>
      </div>

      <div className="card p-3 md:p-4">
        <QuickAddTask
          defaults={{
            due: view === 'today' ? today : undefined,
            listId: activeList?.id,
          }}
        />
        <div className="mt-1">{body}</div>
      </div>

      <p className="mt-4 px-1 text-xs text-slate-400 dark:text-slate-500">
        Tip: type dates naturally (“tomorrow 9am”, “every monday”, “dec 20”), add <b>#list</b> to file it, and{' '}
        <b>!</b>, <b>!!</b> or <b>!!!</b> for priority.
      </p>

      <TaskEditor task={editing} onClose={() => setEditing(null)} />
      {listSheet && (
        <ListSheet
          list={listSheet === 'new' ? null : listSheet}
          onClose={() => setListSheet(null)}
          onDeleted={() => setView('all')}
          onCreated={(l) => setView(`list:${l.id}`)}
        />
      )}
    </div>
  )
}

function Tab({
  active,
  onClick,
  count,
  children,
}: {
  active: boolean
  onClick: () => void
  count?: number
  children: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition',
        active
          ? 'border-accent-600 bg-accent-600 text-white'
          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
      )}
    >
      {children}
      {count !== undefined && count > 0 && (
        <span className={cx('text-xs', active ? 'text-accent-100' : 'text-slate-400')}>{count}</span>
      )}
    </button>
  )
}

export function Group({ title, tone, children }: { title: string; tone?: 'danger'; children: ReactNode }) {
  return (
    <div className="mt-3 first:mt-1">
      <h3
        className={cx(
          'px-2 text-xs font-semibold tracking-wide uppercase',
          tone === 'danger' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400 dark:text-slate-500',
        )}
      >
        {title}
      </h3>
      <ul className="mt-0.5">{children}</ul>
    </div>
  )
}

function ListSheet({
  list,
  onClose,
  onDeleted,
  onCreated,
}: {
  list: TaskList | null
  onClose: () => void
  onDeleted: () => void
  onCreated: (l: TaskList) => void
}) {
  const [name, setName] = useState(list?.name ?? '')
  const [color, setColor] = useState<ColorName>(asColor(list?.color))

  async function save() {
    if (!name.trim()) return
    if (list) await updateList(list.id, { name: name.trim(), color })
    else onCreated(await createList(name, color))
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
                if (confirm(`Delete the list “${list.name}”? Its tasks are kept.`)) {
                  await deleteList(list.id)
                  onDeleted()
                  onClose()
                }
              }}
            >
              <Trash2 size={16} /> Delete
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={save} disabled={!name.trim()}>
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
        <Field label="Name">
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="e.g. School" />
        </Field>
        <Field label="Color">
          <ColorPicker value={color} onChange={setColor} />
        </Field>
      </form>
    </Sheet>
  )
}
