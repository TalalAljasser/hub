import { ChevronDown, ExternalLink, FolderGit2, FolderKanban, Plus, Star, Target } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, Empty, cx } from '../../components/ui'
import { QuickAddTask, TaskRow } from '../../components/tasks'
import { formatNumber, t, tn } from '../../i18n'
import { DOT, asColor } from '../../lib/colors'
import { todayKey } from '../../lib/dates'
import { useNow } from '../../lib/hooks'
import { sortTasks } from '../../store'
import type { Goal, Task, TaskList } from '../../types'
import { useRepoActivity } from './github'
import { dueLabel, isProject, parseGitHubRepo, projectProgress, timeAgo } from './logic'
import { ProgressBar } from './ProgressBar'

type Counts = Map<string, { done: number; total: number }>

/** Active projects by due date (undated last), then by name. */
function byDue(a: TaskList, b: TaskList): number {
  const ad = a.due ?? '9999'
  const bd = b.due ?? '9999'
  return ad === bd ? a.name.localeCompare(b.name) : ad < bd ? -1 : 1
}

function DueText({ due, done }: { due: string; done: boolean }) {
  const today = todayKey()
  const late = !done && due < today
  return <span className={cx(late ? 'font-medium text-rose-600 dark:text-rose-400' : '')}>{done ? t('Finished') : dueLabel(due, today)}</span>
}

/** Every project with its progress; archived ones tucked away at the bottom. */
export function ProjectsView({ lists, tasks, onOpen, onNew }: { lists: TaskList[]; tasks: Task[]; onOpen: (id: string) => void; onNew: () => void }) {
  const [showArchived, setShowArchived] = useState(false)
  const projects = lists.filter(isProject)
  const active = projects.filter((p) => !p.archived).sort(byDue)
  const archived = projects.filter((p) => p.archived).sort((a, b) => a.name.localeCompare(b.name))

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm text-slate-500 dark:text-slate-400">{active.length ? tn(active.length, '{n} on the go', '{n} on the go') : t('Side projects, coursework, anything with an end.')}</p>
        <Button size="sm" variant="primary" onClick={onNew}>
          <Plus size={14} /> {t('New project')}
        </Button>
      </div>
      {active.length === 0 ? (
        <div className="card">
          <Empty icon={<FolderKanban size={40} />} title={t('No projects yet')}>
            {t('A project is a list with an aim: a description, a due date, links and a progress bar. Tap New project to start one.')}
          </Empty>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {active.map((p) => (
            <ProjectCard key={p.id} project={p} tasks={tasks} onOpen={() => onOpen(p.id)} />
          ))}
        </div>
      )}
      {archived.length > 0 && (
        <div className="mt-5">
          <button
            type="button"
            className="flex items-center gap-1 px-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500"
            onClick={() => setShowArchived((s) => !s)}
            aria-expanded={showArchived}
          >
            <ChevronDown size={14} className={cx('transition', !showArchived && '-rotate-90 rtl:rotate-90')} /> {t('Archived ({count})', { count: archived.length })}
          </button>
          {showArchived && (
            <div className="mt-2 grid gap-3 opacity-80 md:grid-cols-2">
              {archived.map((p) => (
                <ProjectCard key={p.id} project={p} tasks={tasks} onOpen={() => onOpen(p.id)} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ProjectCard({ project, tasks, onOpen }: { project: TaskList; tasks: Task[]; onOpen: () => void }) {
  const pr = projectProgress(tasks, project.id)
  const color = asColor(project.color)
  const finished = pr.total > 0 && pr.done === pr.total
  return (
    <button type="button" onClick={onOpen} className="card flex w-full flex-col gap-2 p-4 text-start transition hover:border-slate-300 active:scale-[0.99] dark:hover:border-slate-700">
      <div className="flex items-center gap-2">
        <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', DOT[color])} />
        <span className="min-w-0 flex-1 truncate font-semibold">{project.name}</span>
        {project.due && (
          <span className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
            <DueText due={project.due} done={finished} />
          </span>
        )}
      </div>
      {project.description && <p className="line-clamp-2 text-sm text-slate-500 dark:text-slate-400">{project.description}</p>}
      <div className="mt-auto">
        <ProgressBar value={pr.value} tone={DOT[color]} label={t('{name} progress', { name: project.name })} />
        <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {pr.total ? t('{done} of {total} done · {pct}%', { done: pr.done, total: pr.total, pct: Math.round(pr.value * 100) }) : t('No tasks yet')}
        </p>
      </div>
    </button>
  )
}

/** One project: what it's about, progress, links (with GitHub activity) and its tasks. */
export function ProjectPage({
  project,
  tasks,
  lists,
  goals,
  counts,
  onOpenTask,
  onOpenGoal,
}: {
  project: TaskList
  tasks: Task[]
  lists: TaskList[]
  goals: Goal[]
  counts: Counts
  onOpenTask: (t: Task) => void
  onOpenGoal: (id: string) => void
}) {
  const [showDone, setShowDone] = useState(false)
  const pr = projectProgress(tasks, project.id)
  const color = asColor(project.color)
  const mine = tasks.filter((x) => x.listId === project.id && !x.parentId)
  const open = sortTasks(mine.filter((x) => !x.done))
  const done = mine.filter((x) => x.done).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
  const goal = project.goalId ? goals.find((g) => g.id === project.goalId) : undefined
  const row = (t: Task) => <TaskRow key={t.id} task={t} lists={lists} onOpen={onOpenTask} steps={counts.get(t.id)} />

  return (
    <div className="space-y-3">
      <section className="card p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          {project.archived ? <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium dark:bg-slate-800">{t('Archived')}</span> : null}
          {project.due && <DueText due={project.due} done={pr.total > 0 && pr.done === pr.total} />}
          {goal && (
            <button type="button" className="inline-flex items-center gap-1 text-accent-700 hover:underline dark:text-accent-400" onClick={() => onOpenGoal(goal.id)}>
              <Target size={12} /> {goal.title}
            </button>
          )}
        </div>
        {project.description && <p className="mt-2 text-sm whitespace-pre-wrap text-slate-700 dark:text-slate-200">{project.description}</p>}
        <div className="mt-3">
          <ProgressBar value={pr.value} tone={DOT[color]} label={t('Progress')} className="h-2" />
          <p className="mt-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {pr.total ? t('{done} of {total} tasks done · {pct}%', { done: pr.done, total: pr.total, pct: Math.round(pr.value * 100) }) : t('Add tasks below to track progress.')}
          </p>
        </div>
        {project.links && project.links.length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
            {project.links.map((l, i) => (
              <ProjectLink key={`${l.url}-${i}`} label={l.label} url={l.url} />
            ))}
          </ul>
        )}
      </section>

      <section className="card p-3 md:p-4">
        <QuickAddTask defaults={{ listId: project.id }} placeholder={t('Add to {name}', { name: project.name })} />
        {open.length === 0 && done.length === 0 ? (
          <Empty icon={<FolderKanban size={36} />} title={t('No tasks yet')}>
            {t('Break the project into tasks above. Each one ticked moves the bar.')}
          </Empty>
        ) : (
          <>
            {open.length > 0 ? <ul className="mt-1">{open.map(row)}</ul> : <p className="px-2 py-4 text-sm text-slate-500 dark:text-slate-400">{t('Everything’s done. 🎉 Archive it from Edit project, or add more.')}</p>}
            {done.length > 0 && (
              <div className="mt-2">
                <button
                  type="button"
                  className="flex items-center gap-1 px-2 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500"
                  onClick={() => setShowDone((s) => !s)}
                  aria-expanded={showDone}
                >
                  <ChevronDown size={14} className={cx('transition', !showDone && '-rotate-90 rtl:rotate-90')} /> {t('Done ({count})', { count: done.length })}
                </button>
                {showDone && <ul className="mt-0.5">{done.map(row)}</ul>}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}

function ProjectLink({ label, url }: { label: string; url: string }) {
  const repo = parseGitHubRepo(url)
  return (
    <li className="text-sm">
      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1.5 text-accent-700 hover:underline dark:text-accent-400">
        {repo ? <FolderGit2 size={14} className="shrink-0" /> : <ExternalLink size={14} className="shrink-0" />}
        <span className="truncate">{label}</span>
      </a>
      {repo && <RepoLine url={url} />}
    </li>
  )
}

function RepoLine({ url }: { url: string }) {
  const a = useRepoActivity(url)
  const now = useNow(60 * 60_000)
  if (!a) return null
  const bits: ReactNode[] = []
  if (a.pushedAt) bits.push(t('Last push {when}', { when: timeAgo(a.pushedAt, now) }))
  bits.push(tn(a.openIssues, '{n} open issue', '{n} open issues'))
  bits.push(
    <span key="stars" className="inline-flex items-center gap-0.5">
      <Star size={11} /> {formatNumber(a.stars)}
    </span>,
  )
  if (a.archived) bits.push(t('Archived on GitHub'))
  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 ps-5 text-xs text-slate-500 dark:text-slate-400">
      {bits.map((b, i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          {i > 0 && <span aria-hidden>·</span>}
          {b}
        </span>
      ))}
    </p>
  )
}
