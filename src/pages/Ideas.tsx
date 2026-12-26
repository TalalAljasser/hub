import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, ArchiveRestore, Lightbulb, ListPlus, Pin, Search, Star, Trash2 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { db } from '../db'
import { SwipeRow } from '../components/SwipeRow'
import { removeWithUndo, toast } from '../components/Toast'
import { Button, Empty, IconButton, PageHeader, Sheet, Skeleton, cx } from '../components/ui'
import { LOCALE, formatNumber, t, tn } from '../i18n'
import { fold } from '../lib/fold'
import { addIdea, ideaToTask, updateIdea } from '../store'
import type { Idea } from '../types'

const MINUTE = 60_000
const DAY = 1440 * MINUTE
const ago = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'always' })

/** "3 days ago" in the app's language, in the largest whole unit (as date-fns' formatDistanceToNowStrict). */
function timeAgo(when: number, now = Date.now()): string {
  const abs = Math.abs(when - now)
  // Rounded as a distance, then given its direction (-0 still reads "0 seconds ago").
  const whole = (unit: number) => (when > now ? 1 : -1) * Math.round(abs / unit)
  if (abs < MINUTE) return ago.format(whole(1000), 'second')
  if (abs < 60 * MINUTE) return ago.format(whole(MINUTE), 'minute')
  if (abs < DAY) return ago.format(whole(60 * MINUTE), 'hour')
  if (abs < 30 * DAY) return ago.format(whole(DAY), 'day')
  if (abs < 365 * DAY && Math.round(abs / (30 * DAY)) < 12) return ago.format(whole(30 * DAY), 'month')
  return ago.format(whole(365 * DAY), 'year')
}

export function IdeaComposer({ compact }: { compact?: boolean }) {
  const [text, setText] = useState('')
  const [saved, setSaved] = useState(false)

  async function save() {
    const value = text
    if (!value.trim()) return
    setText('')
    if (await addIdea(value)) {
      setSaved(true)
      setTimeout(() => setSaved(false), 1500)
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <textarea
        className={cx('field resize-none', compact ? 'min-h-11' : 'min-h-20')}
        rows={compact ? 1 : 3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            void save()
          }
        }}
        placeholder={compact ? t('Jot down an idea…') : t('What’s the idea? Add #tags to group them. Enter to save.')}
        aria-label={t('New idea')}
        enterKeyHint="done"
      />
      {!compact && (
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs text-accent-700 dark:text-accent-400">{saved && `✓ ${t('Saved')}`}</span>
          <Button type="submit" variant="primary" size="sm" disabled={!text.trim()}>
            {t('Save idea')}
          </Button>
        </div>
      )}
      {compact && saved && <p className="mt-1 text-xs text-accent-700 dark:text-accent-400">✓ {t('Saved to Ideas')}</p>}
    </form>
  )
}

/** Shows #tags in a different color. */
export function IdeaText({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/((?:^|\s)#[\p{L}\p{N}_-]+)/u)
  return (
    <p className={cx('break-words whitespace-pre-wrap', className)}>
      {parts.map((p, i) =>
        /#[\p{L}\p{N}_-]+/u.test(p) && i % 2 === 1 ? (
          <span key={i} className="font-medium text-accent-700 dark:text-accent-400">
            {p}
          </span>
        ) : (
          p
        ),
      )}
    </p>
  )
}

const NO_IDEAS: Idea[] = []

type Filter = { kind: 'all' } | { kind: 'starred' } | { kind: 'archived' } | { kind: 'tag'; tag: string }

export function IdeasPage() {
  const loaded = useLiveQuery(() => db.ideas.orderBy('createdAt').reverse().toArray(), [])
  const ideas = loaded ?? NO_IDEAS
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>({ kind: 'all' })
  const [editing, setEditing] = useState<Idea | null>(null)

  const tags = useMemo(() => {
    const m = new Map<string, number>()
    for (const i of ideas) if (!i.archived) for (const tag of i.tags) m.set(tag, (m.get(tag) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [ideas])

  const shown = ideas.filter((i) => {
    if (filter.kind === 'archived') {
      if (!i.archived) return false
    } else if (i.archived) return false
    if (filter.kind === 'starred' && !i.starred) return false
    if (filter.kind === 'tag' && !i.tags.includes(filter.tag)) return false
    if (q && !fold(i.text).includes(fold(q))) return false
    return true
  })
  const pinned = shown.filter((i) => i.pinned)
  const rest = shown.filter((i) => !i.pinned)
  const activeCount = ideas.filter((i) => !i.archived).length

  return (
    <div>
      <PageHeader title={t('Ideas')} subtitle={tn(activeCount, '{n} idea', '{n} ideas')} />

      <div className="card mb-4 p-3 md:p-4">
        <IdeaComposer />
      </div>

      <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative md:w-64">
          <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="field py-1.5 ps-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search ideas')} aria-label={t('Search ideas')} />
        </div>
        <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:flex-wrap md:px-0">
          <FilterChip active={filter.kind === 'all'} onClick={() => setFilter({ kind: 'all' })}>
            {t('All')}
          </FilterChip>
          <FilterChip active={filter.kind === 'starred'} onClick={() => setFilter({ kind: 'starred' })}>
            <Star size={13} /> {t('Starred')}
          </FilterChip>
          {tags.map(([tag, n]) => (
            <FilterChip key={tag} active={filter.kind === 'tag' && filter.tag === tag} onClick={() => setFilter({ kind: 'tag', tag })}>
              #{tag} <span className="opacity-60">{formatNumber(n)}</span>
            </FilterChip>
          ))}
          <FilterChip active={filter.kind === 'archived'} onClick={() => setFilter({ kind: 'archived' })}>
            <Archive size={13} /> {t('Archived')}
          </FilterChip>
        </div>
      </div>

      {!loaded ? (
        <div className="columns-1 gap-3 sm:columns-2 lg:columns-3" aria-busy="true">
          {[0, 1, 2].map((n) => (
            <div key={n} className="card mb-3 space-y-2 p-3.5">
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="w-2/3" />
              <Skeleton className="w-1/4" />
            </div>
          ))}
        </div>
      ) : shown.length === 0 ? (
        <Empty icon={<Lightbulb size={40} />} title={q || filter.kind !== 'all' ? t('No matching ideas') : t('No ideas yet')}>
          {!q && filter.kind === 'all' && t('Big or small, put them here so they don’t get lost.')}
        </Empty>
      ) : (
        <>
          {pinned.length > 0 && (
            <>
              <h3 className="mb-2 px-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">{t('Pinned')}</h3>
              <IdeaGrid ideas={pinned} onOpen={setEditing} />
              {rest.length > 0 && <h3 className="mt-5 mb-2 px-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">{t('Others')}</h3>}
            </>
          )}
          <IdeaGrid ideas={rest} onOpen={setEditing} />
        </>
      )}

      {editing && <IdeaEditor key={editing.id} idea={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'inline-flex shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-sm font-medium transition',
        active
          ? 'border-accent-600 bg-accent-600 text-white'
          : 'border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300',
      )}
    >
      {children}
    </button>
  )
}

/** Archive or restore, with Undo in the toast. */
async function setArchived(idea: Idea, archived: boolean, text?: string) {
  await updateIdea(idea.id, { archived: archived ? 1 : 0, ...(text !== undefined && { text }) })
  toast(archived ? t('Idea archived') : t('Idea restored'), { undo: () => updateIdea(idea.id, { archived: idea.archived ? 1 : 0 }) })
}

function IdeaGrid({ ideas, onOpen }: { ideas: Idea[]; onOpen: (i: Idea) => void }) {
  return (
    <div className="columns-1 gap-3 sm:columns-2 lg:columns-3">
      {ideas.map((i) => (
        <SwipeRow
          key={i.id}
          className="animate-enter mb-3 break-inside-avoid rounded-2xl"
          right={{
            label: i.pinned ? t('Unpin') : t('Pin'),
            icon: <Pin size={16} />,
            tone: 'bg-accent-600',
            onAction: () => void updateIdea(i.id, { pinned: i.pinned ? 0 : 1 }),
          }}
          left={{
            label: i.archived ? t('Restore') : t('Archive'),
            icon: i.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />,
            tone: 'bg-slate-500',
            exit: true,
            onAction: () => void setArchived(i, !i.archived),
          }}
        >
          <article
            role="button"
            tabIndex={0}
            onClick={() => onOpen(i)}
            onKeyDown={(e) => {
              // Not from Pin or Star inside.
              if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
              e.preventDefault()
              onOpen(i)
            }}
            className="card cursor-pointer p-3.5 transition outline-none hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-accent-500/40 focus-visible:ring-inset active:scale-[0.99] dark:hover:border-slate-700"
          >
            <IdeaText text={i.text} className="text-[15px] leading-relaxed" />
            <footer className="mt-2 flex items-center justify-between text-xs text-slate-400">
              <span>{timeAgo(i.createdAt)}</span>
              <div className="flex items-center" onClick={(e) => e.stopPropagation()}>
                <IconButton
                  label={i.pinned ? t('Unpin') : t('Pin')}
                  className={cx('h-7 w-7', i.pinned && 'text-accent-600 dark:text-accent-400')}
                  onClick={() => updateIdea(i.id, { pinned: i.pinned ? 0 : 1 })}
                >
                  <Pin size={14} fill={i.pinned ? 'currentColor' : 'none'} />
                </IconButton>
                <IconButton
                  label={i.starred ? t('Unstar') : t('Star')}
                  className={cx('h-7 w-7', i.starred && 'text-amber-500')}
                  onClick={() => updateIdea(i.id, { starred: i.starred ? 0 : 1 })}
                >
                  <Star size={14} fill={i.starred ? 'currentColor' : 'none'} />
                </IconButton>
              </div>
            </footer>
          </article>
        </SwipeRow>
      ))}
    </div>
  )
}

function IdeaEditor({ idea, onClose }: { idea: Idea; onClose: () => void }) {
  const [text, setText] = useState(idea.text)

  async function save() {
    if (text.trim() && text !== idea.text) await updateIdea(idea.id, { text: text.trim() })
    onClose()
  }

  return (
    <Sheet
      open
      onClose={save}
      title={t('Idea')}
      footer={
        <>
          <Button
            variant="danger"
            onClick={async () => {
              // Keeps any edits, so Undo brings back what was on screen.
              if (text.trim() && text !== idea.text) await updateIdea(idea.id, { text: text.trim() })
              onClose()
              await removeWithUndo('ideas', idea.id, t('Idea deleted'))
            }}
          >
            <Trash2 size={16} /> {t('Delete')}
          </Button>
          <Button variant="primary" onClick={save}>
            {t('Done')}
          </Button>
        </>
      }
    >
      <textarea className="field min-h-40 leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} aria-label={t('Idea text')} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={async () => {
            if (text !== idea.text) await updateIdea(idea.id, { text })
            const task = await ideaToTask({ ...idea, text })
            onClose()
            toast(t('Added to Tasks (and archived here)'), {
              tone: 'success',
              undo: async () => {
                await db.tasks.delete(task.id)
                await updateIdea(idea.id, { archived: idea.archived ? 1 : 0 })
              },
            })
          }}
        >
          <ListPlus size={15} /> {t('Make it a task')}
        </Button>
        <Button
          size="sm"
          onClick={async () => {
            onClose()
            await setArchived(idea, !idea.archived, text.trim() || idea.text)
          }}
        >
          {idea.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
          {idea.archived ? t('Restore') : t('Archive')}
        </Button>
      </div>
      <p className="mt-4 text-xs text-slate-400">
        {idea.updatedAt !== idea.createdAt
          ? t('Created {date} · edited {ago}', { date: new Date(idea.createdAt).toLocaleString(LOCALE), ago: timeAgo(idea.updatedAt) })
          : t('Created {date}', { date: new Date(idea.createdAt).toLocaleString(LOCALE) })}
      </p>
    </Sheet>
  )
}
