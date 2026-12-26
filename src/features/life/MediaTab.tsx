import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRightLeft, Clapperboard, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { db } from '../../db'
import { removeWithUndo } from '../../components/Toast'
import { Button, Empty, Field, PageHeader, Segmented, Sheet, cx } from '../../components/ui'
import { formatNumber, msg, t, tn } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { MediaItem, MediaKind } from '../../types'
import { MEDIA_KINDS, MEDIA_ORDER, activeFilter, statusLabel } from './media'
import { MediaImport, type ListItemToMove } from './MediaImport'
import { MediaSearch } from './MediaSearch'
import { updateMedia } from './mediaStore'
import { Poster, Stars } from './Poster'
import { useNotesDraft } from './useNotesDraft'
import { TabSkeleton } from '../help/Loading'

type Status = MediaItem['status']
type Filter = MediaKind | 'all'

const GENERIC: Record<Status, string> = { want: msg('Up next'), doing: msg('On the go'), done: msg('Finished') }

const yearOf = (y: number | undefined) => (y ? formatNumber(y, { useGrouping: false }) : '')

/** Life → Watch & read: films, TV, books and podcasts with covers, by want / now / done. */
export function MediaTab() {
  const items = useLiveQuery(() => db.media.toArray(), [])
  const toMove = useLiveQuery(async () => {
    const lists = await db.checklists.filter((l) => l.kind === 'watch' || l.kind === 'read').toArray()
    if (!lists.length) return [] as ListItemToMove[]
    const byId = new Map(lists.map((l) => [l.id, l]))
    const open = await db.checklistItems.where('listId').anyOf([...byId.keys()]).filter((i) => !i.done).toArray()
    return open.sort((a, b) => a.order - b.order).map((item) => ({ item, list: byId.get(item.listId)! }))
  }, [])
  const [chosen, setFilter] = useState<Filter>('all')
  const [status, setStatus] = useState<Status>('want')
  const [adding, setAdding] = useState(false)
  const [moving, setMoving] = useState(false)
  const [open, setOpen] = useState<MediaItem | null>(null)

  const all = useMemo(() => items ?? [], [items])
  const kindsHere = MEDIA_ORDER.filter((k) => all.some((i) => i.kind === k))
  const filter = activeFilter(chosen, kindsHere)
  const inKind = filter === 'all' ? all : all.filter((i) => i.kind === filter)
  const shown = inKind
    .filter((i) => i.status === status)
    .sort((a, b) => (status === 'done' ? b.updatedAt - a.updatedAt : a.createdAt - b.createdAt))
  const label = (s: Status) => (filter === 'all' ? t(GENERIC[s]) : statusLabel(filter, s))
  const count = (s: Status) => inKind.filter((i) => i.status === s).length

  if (!items) return <TabSkeleton rows={4} />
  const openItem = open ? all.find((i) => i.id === open.id) : undefined

  return (
    <div>
      <PageHeader
        subtitle={all.length ? t('{want} up next · {doing} on the go', { want: all.filter((i) => i.status === 'want').length, doing: all.filter((i) => i.status === 'doing').length }) : t('Films, TV, books and podcasts')}
        action={
          <Button variant="primary" size="sm" onClick={() => setAdding(true)}>
            <Plus size={15} /> {t('Add')}
          </Button>
        }
      />

      {!!toMove?.length && (
        <div className="card mb-4 flex items-center gap-3 p-3">
          <ArrowRightLeft size={18} className="shrink-0 text-violet-500" />
          <p className="min-w-0 flex-1 text-sm">
            {tn(toMove.length, '{n} thing is on your watch and read lists. Move it here, with covers?', '{n} things are on your watch and read lists. Move them here, with covers?')}
          </p>
          <Button size="sm" onClick={() => setMoving(true)}>
            {t('Move')}
          </Button>
        </div>
      )}

      {all.length === 0 ? (
        <div className="card">
          <Empty icon={<Clapperboard size={40} />} title={t('Nothing on your list yet')}>
            {t('Search for a film, show, book or podcast and add it with its cover. Mark what you’re on now, and rate what you finish.')}
          </Empty>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {kindsHere.length > 1 ? (
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 [scrollbar-width:none]">
                {(['all', ...kindsHere] as Filter[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilter(k)}
                    aria-pressed={filter === k}
                    className={cx(
                      'shrink-0 rounded-full px-3 py-1 text-sm font-medium transition',
                      filter === k ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300',
                    )}
                  >
                    {k === 'all' ? t('All') : t(MEDIA_KINDS[k].plural)}
                  </button>
                ))}
              </div>
            ) : (
              <span />
            )}
            <Segmented
              value={status}
              onChange={setStatus}
              options={(['want', 'doing', 'done'] as Status[]).map((s) => ({ value: s, label: `${label(s)}${count(s) ? ` · ${formatNumber(count(s))}` : ''}` }))}
            />
          </div>

          {shown.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-400">{status === 'doing' ? t('Nothing on the go. Open one and mark it started.') : status === 'done' ? t('Nothing finished yet.') : t('Nothing up next.')}</p>
          ) : (
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
              {shown.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => {
                      haptic()
                      setOpen(m)
                    }}
                    className="block w-full text-start transition active:scale-[0.98]"
                  >
                    <Poster src={m.poster} kind={m.kind} title={m.title} className="shadow-sm" />
                    <span className="mt-1.5 line-clamp-2 text-[13px] leading-tight font-medium">{m.title}</span>
                    {m.status === 'done' && m.rating ? (
                      <Stars value={m.rating} size={11} />
                    ) : (
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{[yearOf(m.year), filter === 'all' ? t(MEDIA_KINDS[m.kind].label) : m.creator].filter(Boolean).join(' · ')}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {adding && <MediaSearch items={all} initialKind={filter === 'all' ? 'movie' : filter} onClose={() => setAdding(false)} />}
      {moving && toMove && <MediaImport todo={toMove} existing={all} onClose={() => setMoving(false)} />}
      {openItem && <MediaSheet item={openItem} onClose={() => setOpen(null)} />}
    </div>
  )
}

function MediaSheet({ item, onClose }: { item: MediaItem; onClose: () => void }) {
  const [notes, typeNotes, flushNotes] = useNotesDraft(item.notes ?? '', (v) => updateMedia(item.id, { notes: v.trim() || undefined }))
  const info = MEDIA_KINDS[item.kind]

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(info.label)}
      footer={
        <>
          <Button
            variant="danger"
            onClick={async () => {
              // Saved first, so Undo brings back what was just typed too.
              await flushNotes()
              await removeWithUndo('media', item.id, t('Removed {name}', { name: item.title }))
              onClose()
            }}
          >
            <Trash2 size={16} /> {t('Remove')}
          </Button>
          <Button variant="primary" onClick={onClose}>
            {t('Done')}
          </Button>
        </>
      }
    >
      <div className="flex gap-4">
        <Poster src={item.poster} kind={item.kind} title={item.title} className="w-28 shrink-0 shadow-sm" />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg leading-tight font-semibold">{item.title}</h3>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{[item.creator, yearOf(item.year)].filter(Boolean).join(' · ') || t(info.label)}</p>
          <div className="mt-3 flex flex-col gap-1.5">
            {(['want', 'doing', 'done'] as Status[]).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={item.status === s}
                onClick={() => {
                  haptic(s === 'done' ? 'success' : 'light')
                  void updateMedia(item.id, { status: s })
                }}
                className={cx(
                  'rounded-lg border px-3 py-1.5 text-start text-sm font-medium transition',
                  item.status === s
                    ? 'border-accent-500 bg-accent-50 text-accent-700 dark:border-accent-400 dark:bg-accent-500/15 dark:text-accent-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800',
                )}
              >
                {statusLabel(item.kind, s)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {item.status === 'done' && (
        <div className="mt-4">
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Your rating')}</span>
          <Stars
            value={item.rating}
            onChange={(v) => {
              haptic()
              void updateMedia(item.id, { rating: v as MediaItem['rating'] })
            }}
          />
        </div>
      )}

      <div className="mt-4 space-y-4">
        <Field label={t('Kind')}>
          <select className="field" value={item.kind} onChange={(e) => void updateMedia(item.id, { kind: e.target.value as MediaKind })}>
            {MEDIA_ORDER.map((k) => (
              <option key={k} value={k}>
                {t(MEDIA_KINDS[k].label)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Notes')}>
          <textarea className="field min-h-20 resize-y" rows={3} value={notes} onChange={(e) => typeNotes(e.target.value)} onBlur={() => void flushNotes()} placeholder={t('Who recommended it, where to watch it, what you thought…')} />
        </Field>
      </div>
    </Sheet>
  )
}
