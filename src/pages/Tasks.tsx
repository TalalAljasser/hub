import { AlarmClock, ArrowLeft, CheckCheck, Feather, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState, type ReactNode } from 'react'
import { db } from '../db'
import { QuickAddTask, TaskEditor, TaskRow, useLists } from '../components/tasks'
import { Button, Empty, PageHeader, cx } from '../components/ui'
import { asColor, DOT } from '../lib/colors'
import { relativeDay, todayKey } from '../lib/dates'
import { clearCompleted, sortTasks } from '../store'
import type { Task, TaskList } from '../types'
import type { PageProps } from '../features/types'
import { Board } from '../features/tasks/Board'
import { LowEnergySuggestion, LowEnergyToggle } from '../features/tasks/Energy'
import { ListSheet } from '../features/tasks/ListSheet'
import { byEnergy, inToday, isLate, isSnoozed, showDay, stepCounts } from '../features/tasks/logic'
import { ProjectPage, ProjectsView } from '../features/tasks/Projects'
import { useLowEnergy } from '../features/tasks/useLowEnergy'
import { useGoals } from '../features/goals/data'
import { GoalsView } from '../features/goals/GoalsView'

const NO_TASKS: Task[] = []

const TABS = ['today', 'upcoming', 'all', 'board', 'projects', 'goals', 'done'] as const
type Tab = (typeof TABS)[number]
type View = Tab | `list:${string}` | `project:${string}` | `goal:${string}`

const TAB_LABELS: Record<Tab, string> = {
  today: 'Today',
  upcoming: 'Upcoming',
  all: 'All',
  board: 'Board',
  projects: 'Projects',
  goals: 'Goals',
  done: 'Done',
}

/** The tab asked for in the link (e.g. #/tasks?tab=goals from the hub's goals glimpse). */
function startView(params?: URLSearchParams): View {
  const p = params ?? new URLSearchParams(location.hash.split('?')[1] ?? '')
  const tab = p.get('tab')
  const goal = p.get('goal')
  if (goal) return `goal:${goal}`
  return TABS.includes(tab as Tab) ? (tab as Tab) : 'today'
}

export function TasksPage({ params }: Partial<PageProps> = {}) {
  const lists = useLists()
  const goals = useGoals()
  const tasks = useLiveQuery(() => db.tasks.toArray(), []) ?? NO_TASKS
  const [view, setView] = useState<View>(() => startView(params))
  const [editing, setEditing] = useState<Task | null>(null)
  const [listSheet, setListSheet] = useState<TaskList | 'new-list' | 'new-project' | null>(null)
  const today = todayKey()
  const energy = useLowEnergy(today)

  // Steps live inside their task, so every view works from top-level tasks only.
  const top = useMemo(() => tasks.filter((t) => !t.parentId), [tasks])
  const counts = useMemo(() => stepCounts(tasks), [tasks])
  const open = useMemo(() => sortTasks(top.filter((t) => !t.done)), [top])
  const todays = open.filter((t) => inToday(t, today))
  const later = open.filter((t) => (showDay(t) ?? '') > today)
  const tally = { today: todays.length, upcoming: later.length, all: open.length }

  const id = view.includes(':') ? view.slice(view.indexOf(':') + 1) : ''
  const activeList = view.startsWith('list:') ? lists.find((l) => l.id === id) : undefined
  const project = view.startsWith('project:') ? lists.find((l) => l.id === id) : undefined
  const tab: Tab | null = view.startsWith('project:') ? 'projects' : view.startsWith('goal:') ? 'goals' : view.startsWith('list:') ? null : (view as Tab)
  const plainLists = lists.filter((l) => l.kind !== 'project')

  const row = (t: Task) => <TaskRow key={t.id} task={t} lists={lists} onOpen={setEditing} steps={counts.get(t.id)} />
  const openList = (l: TaskList) => setView(l.kind === 'project' ? `project:${l.id}` : `list:${l.id}`)

  let body: ReactNode
  let withQuickAdd = true

  if (view === 'today') {
    const snoozedCount = open.filter((t) => isSnoozed(t, today)).length
    let groups: ReactNode
    if (todays.length === 0) {
      groups = (
        <Empty icon={<CheckCheck size={40} />} title="Nothing due today">
          Add something above, or enjoy the free time.
        </Empty>
      )
    } else if (energy.on) {
      const { easy, other, hard } = byEnergy(todays)
      groups = (
        <>
          {easy.length > 0 && <Group title="Easy ones">{easy.map(row)}</Group>}
          {other.length > 0 && <Group title={easy.length ? 'The rest' : 'Today'}>{other.map(row)}</Group>}
          {hard.length > 0 && (
            <Group title="When you’ve more energy" muted>
              {hard.map(row)}
            </Group>
          )}
          {easy.length === 0 && <p className="mt-2 px-2 text-xs text-slate-400 dark:text-slate-500">Mark easy tasks with ~easy in quick add, or Energy in a task.</p>}
        </>
      )
    } else {
      const overdue = todays.filter((t) => isLate(t, today))
      const rest = todays.filter((t) => !isLate(t, today))
      groups = (
        <>
          {overdue.length > 0 && (
            <Group title="Overdue" tone="danger">
              {overdue.map(row)}
            </Group>
          )}
          {rest.length > 0 && <Group title="Today">{rest.map(row)}</Group>}
        </>
      )
    }
    body = (
      <>
        {groups}
        {snoozedCount > 0 && (
          <button type="button" className="mt-3 flex items-center gap-1.5 px-2 text-xs text-slate-500 hover:underline dark:text-slate-400" onClick={() => setView('upcoming')}>
            <AlarmClock size={12} /> {snoozedCount} snoozed for later
          </button>
        )}
      </>
    )
  } else if (view === 'upcoming') {
    const byDay = new Map<string, Task[]>()
    for (const t of [...later].sort((a, b) => showDay(a)!.localeCompare(showDay(b)!))) {
      const d = showDay(t)!
      byDay.set(d, [...(byDay.get(d) ?? []), t])
    }
    body =
      later.length === 0 ? (
        <Empty icon={<ListChecks size={40} />} title="Nothing scheduled ahead">
          Tasks with a date after today, and snoozed ones, show here.
        </Empty>
      ) : (
        [...byDay.entries()].map(([day, ts]) => (
          <Group key={day} title={relativeDay(day)}>
            {ts.map(row)}
          </Group>
        ))
      )
  } else if (view === 'done') {
    const done = top.filter((t) => t.done).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
    const projectIds = new Set(lists.filter((l) => l.kind === 'project').map((l) => l.id))
    const clearable = done.filter((t) => !(t.listId && projectIds.has(t.listId))).length
    body =
      done.length === 0 ? (
        <Empty icon={<CheckCheck size={40} />} title="No finished tasks yet">
          Tick a task off (or swipe it right) and it lands here.
        </Empty>
      ) : (
        <>
          {clearable > 0 && (
            <div className="mb-2 flex items-center justify-end gap-2">
              {clearable < done.length && <span className="text-xs text-slate-400 dark:text-slate-500">Project tasks stay for their progress.</span>}
              <Button size="sm" variant="danger" onClick={() => void clearCompleted()}>
                <Trash2 size={14} /> Clear {clearable} finished
              </Button>
            </div>
          )}
          <ul>{done.map(row)}</ul>
        </>
      )
  } else if (view === 'board') {
    // Outside the card, so the columns can scroll edge to edge on a phone.
    withQuickAdd = false
    body = (
      <>
        <div className="card mb-3 p-3 md:p-4">
          <QuickAddTask />
        </div>
        <Board tasks={top} lists={lists} counts={counts} onOpen={setEditing} />
      </>
    )
  } else if (view === 'projects') {
    withQuickAdd = false
    body = <ProjectsView lists={lists} tasks={tasks} onOpen={(pid) => setView(`project:${pid}`)} onNew={() => setListSheet('new-project')} />
  } else if (project) {
    withQuickAdd = false
    body = <ProjectPage project={project} tasks={tasks} lists={lists} goals={goals} counts={counts} onOpenTask={setEditing} onOpenGoal={(gid) => setView(`goal:${gid}`)} />
  } else if (view === 'goals' || view.startsWith('goal:')) {
    withQuickAdd = false
    body = (
      <GoalsView
        selected={view.startsWith('goal:') ? id : null}
        onSelect={(gid) => setView(gid ? `goal:${gid}` : 'goals')}
        lists={lists}
        counts={counts}
        onOpenTask={setEditing}
        onOpenList={openList}
      />
    )
  } else {
    const subset = activeList ? open.filter((t) => t.listId === activeList.id) : open
    const groups: [string, Task[], 'danger' | undefined][] = [
      ['Overdue', subset.filter((t) => isLate(t, today)), 'danger'],
      ['Today', subset.filter((t) => inToday(t, today) && !isLate(t, today)), undefined],
      ['Upcoming', subset.filter((t) => (showDay(t) ?? '') > today), undefined],
      ['No date', subset.filter((t) => !showDay(t)), undefined],
    ]
    body =
      subset.length === 0 ? (
        <Empty icon={<ListChecks size={40} />} title={activeList ? `${activeList.name} is empty` : 'No open tasks'}>
          {activeList ? `Add a task above, or type #${activeList.name} in any quick add.` : 'Add one above.'}
        </Empty>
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

  const header = project ? (
    <PageHeader
      subtitle={
        <button type="button" className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200" onClick={() => setView('projects')}>
          <ArrowLeft size={15} />
          <span className={cx('h-2.5 w-2.5 rounded-full', DOT[asColor(project.color)])} />
          {project.name}
        </button>
      }
      action={
        <Button size="sm" variant="ghost" onClick={() => setListSheet(project)}>
          <Pencil size={14} /> Edit project
        </Button>
      }
    />
  ) : activeList ? (
    <PageHeader
      subtitle={`#${activeList.name}`}
      action={
        <Button size="sm" variant="ghost" onClick={() => setListSheet(activeList)}>
          <Pencil size={14} /> Edit list
        </Button>
      }
    />
  ) : tab === 'projects' || tab === 'goals' ? null : (
    <PageHeader
      subtitle={`${tally.today} due today · ${tally.all} open`}
      action={view === 'today' && <LowEnergyToggle on={energy.on} onChange={energy.setOn} />}
    />
  )

  return (
    <div>
      {header}

      <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:flex-wrap md:px-0">
        {TABS.map((t) => (
          <Tab key={t} active={tab === t} onClick={() => setView(t)} count={t === 'today' || t === 'upcoming' || t === 'all' ? tally[t] : undefined}>
            {TAB_LABELS[t]}
          </Tab>
        ))}
        <span className="mx-1 w-px shrink-0 self-stretch bg-slate-200 dark:bg-slate-800" />
        {plainLists.map((l) => (
          <Tab key={l.id} active={view === `list:${l.id}`} onClick={() => setView(`list:${l.id}`)} count={open.filter((t) => t.listId === l.id).length}>
            <span className={cx('h-2 w-2 rounded-full', DOT[asColor(l.color)])} />
            {l.name}
          </Tab>
        ))}
        <Tab active={false} onClick={() => setListSheet('new-list')}>
          <Plus size={14} /> List
        </Tab>
      </div>

      {view === 'today' && energy.suggest !== null && <LowEnergySuggestion score={energy.suggest} onYes={() => energy.setOn(true)} onNo={energy.dismiss} />}

      {withQuickAdd ? (
        <div className="card p-3 md:p-4">
          <QuickAddTask
            defaults={{
              due: view === 'today' ? today : undefined,
              listId: activeList?.id,
            }}
          />
          {view === 'today' && energy.on && (
            <p className="mt-1 flex items-center gap-1.5 px-1 text-xs text-emerald-700 dark:text-emerald-400">
              <Feather size={12} /> Low-energy mode: easy tasks first, just for today.
            </p>
          )}
          <div className="mt-1">{body}</div>
        </div>
      ) : (
        body
      )}

      {withQuickAdd && (
        <p className="mt-4 px-1 text-xs text-slate-400 dark:text-slate-500">
          Tip: type dates naturally (“tomorrow 9am”, “every monday”, “dec 20”), add <b>#list</b> to file it, <b>!</b>, <b>!!</b> or <b>!!!</b> for priority,{' '}
          <b>remind 2d</b> (or 1h, 1w) for an early reminder, and <b>~easy</b> or <b>~hard</b> for energy. Swipe a task right to finish it, left to snooze it; hold it
          for more snooze times.
        </p>
      )}

      <TaskEditor task={editing} onClose={() => setEditing(null)} />
      {listSheet && (
        <ListSheet
          list={typeof listSheet === 'string' ? null : listSheet}
          kind={listSheet === 'new-project' ? 'project' : 'list'}
          onClose={() => setListSheet(null)}
          onDeleted={() => setView(project ? 'projects' : 'all')}
          onCreated={openList}
        />
      )}
    </div>
  )
}

function Tab({ active, onClick, count, children }: { active: boolean; onClick: () => void; count?: number; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition',
        active
          ? 'border-accent-600 bg-accent-600 text-white'
          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
      )}
    >
      {children}
      {count !== undefined && count > 0 && <span className={cx('text-xs', active ? 'text-accent-100' : 'text-slate-400')}>{count}</span>}
    </button>
  )
}

function Group({ title, tone, muted, children }: { title: string; tone?: 'danger'; muted?: boolean; children: ReactNode }) {
  return (
    <div className={cx('mt-3 first:mt-1', muted && 'opacity-70')}>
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
