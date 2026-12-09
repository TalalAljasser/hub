import { addDays } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getOwn } from '../../db'
import { Square } from '../../components/Square'
import { cx } from '../../components/ui'
import { t, tn } from '../../i18n'
import { tx } from '../../i18n/react'
import { fromKey, toKey, todayKey } from '../../lib/dates'
import type { SquareProps } from '../types'
import { MOODS, moodOf } from './kinds'
import { useRecordWhoopDays } from './insightsData'
import { comingUp, journalId, whenWords, type ComingItem } from './logic'
import { saveJournal } from './store'

function note(item: ComingItem): string {
  switch (item.kind) {
    case 'birthday':
      return item.turning ? tn(item.turning, 'turns {n}', 'turns {n}') : t('birthday')
    case 'expiry':
      return t('expires')
    case 'subscription':
      return t('renews')
    case 'exam':
      return t('exam')
    case 'trip':
      return t('trip')
  }
}

/** Life: the next things coming up (birthdays, renewals, exams, trips), then today's mood. */
export function LifeSquare({ go, now, size = 'small' }: SquareProps) {
  const today = todayKey(now)
  // Whoop only gives the latest numbers; keep a day-by-day record for Insights.
  useRecordWhoopDays()
  const items = useLiveQuery(async () => {
    const end = toKey(addDays(fromKey(today), 30))
    const [people, expiries, subscriptions, exams, trips] = await Promise.all([
      db.people.toArray(),
      db.expiries.where('date').between(today, end, true, true).toArray(),
      db.subscriptions.toArray(),
      db.exams.where('date').between(today, end, true, true).toArray(),
      db.trips.toArray(),
    ])
    return comingUp({ people, expiries, subscriptions, exams, trips }, today, 30)
  }, [today])
  const entry = useLiveQuery(() => getOwn(db.journal, journalId(today)).then((e) => e ?? null), [today])
  const mood = moodOf(entry?.mood)
  const first = items?.[0]

  return (
    <Square section="life" go={go} size={size} params={first?.kind === 'birthday' ? { tab: 'people' } : first?.kind === 'trip' ? { tab: 'trips', trip: first.id } : first ? { tab: 'renewals' } : undefined}>
      {!items ? null : items.length === 0 ? (
        <p className="text-sm leading-snug text-slate-500 dark:text-slate-400">{t('Nothing coming up in the next 30 days.')}</p>
      ) : (
        <ul className="-mt-0.5 space-y-1.5">
          {items.slice(0, size === 'large' ? 7 : 3).map((item, i) => (
            <li key={`${item.kind}-${item.id}`} className={cx('min-w-0', i === 2 && size !== 'large' && 'hidden md:block')}>
              <p className="truncate text-[13px] leading-snug font-medium">{item.name}</p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {note(item)} ·{' '}
                <span className={cx(item.days <= 3 && 'font-semibold text-orange-600 dark:text-orange-400')}>
                  {item.days === 0 && item.kind === 'birthday' ? t('today 🎉') : whenWords(item.days)}
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto">
        {entry === undefined ? null : mood ? (
          <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="text-base leading-none" aria-hidden>
              {mood.emoji}
            </span>
            <span>{tx('Today: {mood}', { mood: <span className="font-medium text-slate-700 dark:text-slate-200">{t(mood.label)}</span> })}</span>
          </p>
        ) : (
          <div className="-mx-1 flex" role="group" aria-label={t('Today’s mood')}>
            {MOODS.map((m) => (
              <button
                key={m.value}
                type="button"
                aria-label={t(m.aria)}
                title={t(m.label)}
                onClick={(e) => {
                  e.stopPropagation()
                  void saveJournal(today, { mood: m.value })
                }}
                className="flex-1 rounded-md py-0.5 text-lg leading-none transition hover:bg-slate-100 active:scale-90 dark:hover:bg-slate-800"
              >
                {m.emoji}
              </button>
            ))}
          </div>
        )}
      </div>
    </Square>
  )
}
