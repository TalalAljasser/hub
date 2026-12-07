import { addDays } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Cake, CalendarClock, GraduationCap, NotebookPen, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { db } from '../../db'
import { Tile } from '../../components/Tile'
import { cx } from '../../components/ui'
import { fromKey, toKey, todayKey } from '../../lib/dates'
import type { Go } from '../../lib/hooks'
import type { TileProps } from '../types'
import { EXPIRY_KINDS, MOODS, formatMoney, moodOf } from './kinds'
import { comingUp, firstLine, journalId, journalStreak, whenWords, type ComingItem } from './logic'
import { saveJournal } from './store'

/* ---------- Journal (1 column) ---------- */

export function JournalTile({ go, now, className }: TileProps) {
  const today = todayKey(now)
  const entry = useLiveQuery(() => db.journal.get(journalId(today)).then((e) => e ?? null), [today])
  const dates = useLiveQuery(() => db.journal.orderBy('date').keys() as Promise<string[]>, [])
  const streak = dates ? journalStreak(dates, today) : 0
  const mood = moodOf(entry?.mood)
  const line = entry ? firstLine(entry.text) : ''

  return (
    <Tile
      label="Journal"
      icon={<NotebookPen size={14} />}
      tone="bg-orange-500"
      meta={streak >= 2 ? <span title={`${streak} days in a row`}>🔥 {streak}</span> : undefined}
      onOpen={() => go('life', { tab: 'journal' })}
      className={className}
    >
      {entry === undefined ? null : mood ? (
        <>
          <div className="flex items-center gap-2">
            <span className="text-3xl leading-none" aria-hidden>
              {mood.emoji}
            </span>
            <span className="font-semibold">{mood.label}</span>
          </div>
          {line ? (
            <p className="mt-2 line-clamp-2 text-sm leading-snug text-slate-500 dark:text-slate-400">{line}</p>
          ) : (
            <p className="mt-auto pt-2 text-sm font-semibold text-orange-600 dark:text-orange-400">Add a few words</p>
          )}
        </>
      ) : (
        <>
          <p className="font-semibold">How’s today?</p>
          {line && <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">{line}</p>}
          <div className="-mx-1 mt-auto flex pt-2" role="group" aria-label="Today’s mood">
            {MOODS.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-label={`Today was ${m.label.toLowerCase()}`}
                title={m.label}
                onClick={(e) => {
                  e.stopPropagation()
                  void saveJournal(today, { mood: m.value })
                }}
                className="flex-1 rounded-lg py-1.5 text-[22px] leading-none transition hover:bg-slate-100 active:scale-90 dark:hover:bg-slate-800"
              >
                {m.emoji}
              </button>
            ))}
          </div>
        </>
      )}
    </Tile>
  )
}

/* ---------- Coming up (2 columns) ---------- */

const SHOWN = 4

function itemIcon(item: ComingItem): { icon: ReactNode; tone: string } {
  switch (item.kind) {
    case 'birthday':
      return { icon: <Cake size={14} />, tone: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300' }
    case 'expiry': {
      const Icon = EXPIRY_KINDS[item.expiryKind ?? 'other']?.icon ?? EXPIRY_KINDS.other.icon
      return { icon: <Icon size={14} />, tone: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300' }
    }
    case 'subscription':
      return { icon: <RefreshCw size={14} />, tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300' }
    case 'exam':
      return { icon: <GraduationCap size={14} />, tone: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300' }
  }
}

function itemNote(item: ComingItem): string {
  switch (item.kind) {
    case 'birthday':
      return item.turning ? `turns ${item.turning}` : 'birthday'
    case 'expiry':
      return 'expires'
    case 'subscription':
      return item.subscription ? `renews · ${formatMoney(item.subscription.amount, item.subscription.currency)}` : 'renews'
    case 'exam':
      return 'exam'
  }
}

function openItem(go: Go, item: ComingItem) {
  if (item.kind === 'birthday') go('life', { tab: 'people' })
  else if (item.kind === 'expiry') go('life', { tab: 'renewals' })
  else if (item.kind === 'subscription') go('money', { tab: 'subscriptions' })
  else go('school', { tab: 'exams' })
}

export function ComingUpTile({ go, now, className }: TileProps) {
  const today = todayKey(now)
  const items = useLiveQuery(async () => {
    const end = toKey(addDays(fromKey(today), 30))
    const [people, expiries, subscriptions, exams] = await Promise.all([
      db.people.toArray(),
      db.expiries.where('date').between(today, end, true, true).toArray(),
      db.subscriptions.toArray(),
      db.exams.where('date').between(today, end, true, true).toArray(),
    ])
    return comingUp({ people, expiries, subscriptions, exams }, today, 30)
  }, [today])

  const first = items?.[0]
  const more = (items?.length ?? 0) - SHOWN

  return (
    <Tile
      label="Coming up"
      icon={<CalendarClock size={14} />}
      tone="bg-orange-500"
      meta={items && items.length > 0 ? 'Next 30 days' : undefined}
      onOpen={() => go('life', { tab: first?.kind === 'birthday' ? 'people' : 'renewals' })}
      className={className}
    >
      {!items ? null : items.length === 0 ? (
        <div className="flex flex-1 flex-col items-start justify-center">
          <p className="text-sm text-slate-500 dark:text-slate-400">Nothing coming up in the next 30 days.</p>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">Birthdays, renewals and exams show up here.</p>
        </div>
      ) : (
        <>
          <ul className="-mx-1.5 -my-1">
            {items.slice(0, SHOWN).map((item) => {
              const { icon, tone } = itemIcon(item)
              return (
                <li key={`${item.kind}-${item.id}`}>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      openItem(go, item)
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-md', tone)}>{icon}</span>
                    <span className="min-w-0 flex-1 truncate text-sm">
                      <span className="font-medium">{item.name}</span>
                      <span className="text-slate-400 dark:text-slate-500"> · {itemNote(item)}</span>
                    </span>
                    <span
                      className={cx(
                        'shrink-0 text-xs tabular-nums',
                        item.days === 0
                          ? 'font-semibold text-orange-600 dark:text-orange-400'
                          : item.days <= 3
                            ? 'font-medium text-slate-700 dark:text-slate-200'
                            : 'text-slate-400 dark:text-slate-500',
                      )}
                    >
                      {item.days === 0 && item.kind === 'birthday' ? 'Today 🎉' : whenWords(item.days)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          {more > 0 && <p className="mt-auto pt-2 text-xs font-medium text-orange-600 dark:text-orange-400">+{more} more</p>}
        </>
      )}
    </Tile>
  )
}
