import { Hourglass, Pin, PinOff, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Square } from '../../components/Square'
import { SwipeRow } from '../../components/SwipeRow'
import { removeWithUndo } from '../../components/Toast'
import { Button, ColorPicker, Empty, Field, Sheet, Skeleton, Toggle, cx } from '../../components/ui'
import { formatNumber, msg, t } from '../../i18n'
import { DOT } from '../../lib/colors'
import { formatDate, formatTime, fromKey, todayKey } from '../../lib/dates'
import { useNow } from '../../lib/hooks'
import { haptic } from '../../lib/haptics'
import type { Countdown } from '../../types'
import type { SquareProps } from '../types'
import { countdownParts, countdownWords, pinnedOnHub, sortCountdowns } from './countdowns'
import { openSheet } from './sheetStore'
import { saveCountdown, setPinned, useCountdowns, useCountdownsOrEmpty, type CountdownInput } from './store'

/* Countdowns: "holiday", "birthday", "big exam". Pinned ones show on the hub. */

export const COUNTDOWN_LOOK = { title: msg('Countdowns'), icon: Hourglass, tone: 'bg-fuchsia-500' }

/** The Countdowns sheet: the list, or the editor when adding or editing one. */
export function CountdownsSheet({ open, onClose, editId, adding }: { open: boolean; onClose: () => void; editId?: string; adding?: boolean }) {
  const list = useCountdowns()
  const [editing, setEditing] = useState<{ id?: string } | null>(null)
  // Opened straight into the editor (from a pill, or "new countdown").
  const [openedFor, setOpenedFor] = useState<string | null>(null)
  const key = `${editId ?? ''}:${adding ? 1 : 0}`
  if (open && openedFor !== key) {
    setOpenedFor(key)
    setEditing(editId ? { id: editId } : adding ? {} : null)
  }
  if (!open && openedFor !== null) setOpenedFor(null)

  const now = useNow(60_000)
  const today = todayKey(now)
  const target = editing?.id ? list?.find((c) => c.id === editing.id) : undefined
  // An existing one opens once it's loaded (if it was deleted meanwhile, the list shows).
  if (editing && (!editing.id || target)) {
    return <CountdownEditor key={editing.id ?? 'new'} open={open} countdown={target} onClose={onClose} onDone={() => (editId || adding ? onClose() : setEditing(null))} />
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('Countdowns')}
      footer={
        <>
          <span className="text-xs text-slate-500 dark:text-slate-400">{t('Swipe right to pin, left to delete.')}</span>
          <Button variant="primary" onClick={() => setEditing({})}>
            <Plus size={16} /> {t('New')}
          </Button>
        </>
      }
    >
      {!list ? (
        <div className="space-y-3">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : list.length === 0 ? (
        <Empty icon={<Hourglass size={40} />} title={t('Nothing to count down to yet')}>
          {t('Add the things you’re looking forward to: a trip, a birthday, the end of a project. Pin one to see it on your hub.')}
        </Empty>
      ) : (
        <ul className="-mx-4 divide-y divide-slate-100 dark:divide-slate-800">
          {sortCountdowns(list, today).map((c) => {
            const parts = countdownParts(c, today, now)
            return (
              <li key={c.id} className="animate-enter">
                <SwipeRow
                  className="bg-white dark:bg-slate-900"
                  right={{ label: c.pinned ? t('Unpin') : t('Pin'), icon: c.pinned ? <PinOff size={18} /> : <Pin size={18} />, tone: 'bg-fuchsia-500', onAction: () => void setPinned(c, !c.pinned) }}
                  left={{ label: t('Delete'), icon: <Trash2 size={18} />, tone: 'bg-rose-500', exit: true, onAction: () => void removeWithUndo('countdowns', c.id, t('“{title}” deleted', { title: c.title })) }}
                >
                  <button type="button" onClick={() => setEditing({ id: c.id })} className={cx('flex w-full items-center gap-3 px-4 py-3 text-start transition active:bg-slate-50 dark:active:bg-slate-800/60', parts.past && 'opacity-60')}>
                    <span className={cx('h-9 w-1 shrink-0 rounded-full', DOT[c.color])} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 font-medium">
                        <span className="truncate">{c.title}</span>
                        {!!c.pinned && <Pin size={12} className="shrink-0 text-fuchsia-500" fill="currentColor" aria-label={t('Pinned')} />}
                      </span>
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {formatDate(fromKey(c.date), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                        {c.time ? ` · ${formatTime(c.time)}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-end">
                      <span className="block text-xl leading-none font-bold tabular-nums">{parts.value}</span>
                      {parts.unit && <span className="text-xs text-slate-500 dark:text-slate-400">{parts.unit}</span>}
                    </span>
                  </button>
                </SwipeRow>
              </li>
            )
          })}
        </ul>
      )}
    </Sheet>
  )
}

function CountdownEditor({ open, countdown, onClose, onDone }: { open: boolean; countdown?: Countdown; onClose: () => void; onDone: () => void }) {
  const [draft, setDraft] = useState<CountdownInput>(() =>
    countdown ? { title: countdown.title, date: countdown.date, time: countdown.time, color: countdown.color, pinned: countdown.pinned } : { title: '', date: '', time: undefined, color: 'violet', pinned: 1 },
  )
  const [error, setError] = useState('')
  const set = (patch: Partial<CountdownInput>) => setDraft((d) => ({ ...d, ...patch }))
  async function save() {
    if (!draft.title.trim()) return setError(t('Give it a name.'))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return setError(t('Pick a date.'))
    await saveCountdown(draft, countdown?.id)
    haptic()
    onDone()
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={countdown ? t('Edit countdown') : t('New countdown')}
      footer={
        <>
          {countdown ? (
            <Button
              variant="danger"
              onClick={() => {
                void removeWithUndo('countdowns', countdown.id, t('“{title}” deleted', { title: countdown.title }))
                onDone()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <Button variant="ghost" onClick={onDone}>
              {t('Cancel')}
            </Button>
          )}
          <Button variant="primary" onClick={() => void save()}>
            {t('Save')}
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
        <Field label={t('What are you counting down to?')}>
          <input className="field" value={draft.title} onChange={(e) => set({ title: e.target.value })} placeholder={t('Holiday, birthday, big exam…')} autoFocus={!countdown} enterKeyHint="done" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Date')}>
            <input type="date" className="field" value={draft.date} onChange={(e) => set({ date: e.target.value })} />
          </Field>
          <Field label={t('Time (optional)')}>
            <input type="time" className="field" value={draft.time ?? ''} onChange={(e) => set({ time: e.target.value || undefined })} />
          </Field>
        </div>
        <Field label={t('Colour')}>
          <ColorPicker value={draft.color} onChange={(color) => set({ color })} />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-sm font-medium">{t('Show on my hub')}</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{t('Pinned countdowns sit at the top of the hub.')}</span>
          </span>
          <Toggle label={t('Show on my hub')} checked={!!draft.pinned} onChange={(on) => set({ pinned: on ? 1 : 0 })} />
        </div>
        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      </form>
    </Sheet>
  )
}

/** Pinned countdowns as little pills near the top of the hub. Nothing when none are pinned. */
export function PinnedCountdowns({ now, className }: { now: Date; className?: string }) {
  const list = useCountdownsOrEmpty()
  const today = todayKey(now)
  const pinned = pinnedOnHub(list, today)
  if (pinned.length === 0) return null
  return (
    <div className={cx('-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:flex-wrap md:px-0', className)} aria-label={t('Countdowns')}>
      {pinned.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => {
            haptic()
            openSheet({ kind: 'countdowns', editId: c.id })
          }}
          className="animate-enter flex shrink-0 items-center gap-2 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-sm shadow-sm shadow-slate-900/[0.03] transition active:scale-95 dark:border-slate-800 dark:bg-slate-900"
        >
          <span className={cx('h-2 w-2 shrink-0 rounded-full', DOT[c.color])} />
          <span className="max-w-[10rem] truncate font-medium">{c.title}</span>
          <span className="text-slate-500 tabular-nums dark:text-slate-400">{countdownWords(c, today, now)}</span>
        </button>
      ))}
    </div>
  )
}

/** The Countdowns square: the next one (or more on bigger squares). Opens the sheet. */
export function CountdownsSquare({ now, size = 'small' }: SquareProps) {
  const list = useCountdowns()
  const today = todayKey(now)
  const upcoming = list ? sortCountdowns(list, today).filter((c) => c.date >= today) : []
  const shown = upcoming.slice(0, size === 'large' ? 5 : size === 'wide' ? 2 : 1)
  return (
    <Square head={COUNTDOWN_LOOK} onOpen={() => openSheet({ kind: 'countdowns', adding: list?.length === 0 || undefined })} size={size} meta={upcoming.length > shown.length ? `+${formatNumber(upcoming.length - shown.length)}` : undefined}>
      {!list ? (
        <div className="space-y-2">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ) : shown.length === 0 ? (
        <>
          <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">{t('Count down to something you’re looking forward to.')}</p>
          <span className="mt-auto inline-flex w-fit items-center gap-1 rounded-full bg-fuchsia-50 px-2.5 py-1 text-xs font-semibold text-fuchsia-700 dark:bg-fuchsia-500/15 dark:text-fuchsia-300">
            <Plus size={12} /> {t('Add one')}
          </span>
        </>
      ) : size === 'small' ? (
        <SquareBig c={shown[0]} today={today} now={now} />
      ) : (
        <ul className={cx('grid min-h-0 gap-2', size === 'wide' && shown.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
          {shown.map((c, i) =>
            size === 'large' && i > 0 ? (
              <li key={c.id} className="flex items-center gap-2 text-sm">
                <span className={cx('h-2 w-2 shrink-0 rounded-full', DOT[c.color])} />
                <span className="min-w-0 flex-1 truncate">{c.title}</span>
                <span className="shrink-0 text-slate-500 tabular-nums dark:text-slate-400">{countdownWords(c, today, now)}</span>
              </li>
            ) : (
              <li key={c.id} className={cx(size === 'large' && 'mb-2')}>
                <SquareBig c={c} today={today} now={now} />
              </li>
            ),
          )}
        </ul>
      )}
    </Square>
  )
}

function SquareBig({ c, today, now }: { c: Countdown; today: string; now: Date }) {
  const parts = countdownParts(c, today, now)
  return (
    <div className="min-w-0">
      <p className="flex items-baseline gap-1">
        <span className="text-[28px] leading-none font-bold tabular-nums">{parts.value}</span>
        {parts.unit && <span className="text-sm text-slate-500 dark:text-slate-400">{parts.unit}</span>}
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-[13px] font-medium">
        <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', DOT[c.color])} />
        <span className="truncate">{c.title}</span>
      </p>
    </div>
  )
}
