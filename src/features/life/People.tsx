import { useLiveQuery } from 'dexie-react-hooks'
import { Cake, Gift, Phone, Search, Trash2, UserPlus, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { db } from '../../db'
import { removeWithUndo } from '../../components/Toast'
import { Button, Empty, Field, PageHeader, Sheet, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { formatDateFns, formatNumber, t, tn } from '../../i18n'
import { fromKey } from '../../lib/dates'
import type { Person } from '../../types'
import { avatarTone, initials } from './avatar'
import { GetInTouch } from './GetInTouch'
import { birthdayKey, birthdayWords, daysInMonth, nextBirthday, parseBirthday, upcomingBirthdays, yearDigits, type NextBirthday } from './logic'
import { CADENCES, cadenceWords, dueWords, touchState } from './nudges'
import { savePerson } from './store'
import { TabSkeleton } from '../help/Loading'

/** January to December in the app's language. */
const monthNames = () => Array.from({ length: 12 }, (_, i) => formatDateFns(new Date(2024, i, 1), 'MMMM'))

export function PeopleTab({ today }: { today: string }) {
  const people = useLiveQuery(() => db.people.toArray(), [])
  const [editing, setEditing] = useState<Person | 'new' | null>(null)
  const [query, setQuery] = useState('')

  const q = query.trim().toLowerCase()
  const shown = useMemo(
    () => (people ?? []).filter((p) => !q || p.name.toLowerCase().includes(q) || (p.giftIdeas ?? '').toLowerCase().includes(q)),
    [people, q],
  )
  const upcoming = useMemo(() => upcomingBirthdays(shown, today), [shown, today])
  const noBirthday = useMemo(
    () => shown.filter((p) => !parseBirthday(p.birthday)).sort((a, b) => a.name.localeCompare(b.name)),
    [shown],
  )

  if (!people) return <TabSkeleton rows={4} />
  const next = upcomingBirthdays(people, today)[0]

  return (
    <div>
      <PageHeader
        subtitle={
          next
            ? next.next.days === 0
              ? t('It’s {name}’s birthday today 🎉', { name: next.person.name.split(' ')[0] })
              : t('Next birthday: {name}, {when}', { name: next.person.name.split(' ')[0], when: birthdayWords(next.next.days).toLowerCase() })
            : people.length > 0
              ? tn(people.length, '{n} person', '{n} people')
              : t('Birthdays, gift ideas and notes')
        }
        action={
          <Button variant="primary" size="sm" onClick={() => setEditing('new')}>
            <UserPlus size={15} /> {t('Add person')}
          </Button>
        }
      />

      {people.length === 0 ? (
        <div className="card">
          <Empty icon={<Users size={40} />} title={t('No one here yet')}>
            {t('Add family and friends with their birthdays, and {app} will remind you the morning of and 3 days before. Set how often you’d like to talk, and {app} nudges you when it’s been a while.', { app: APP_NAME })}
          </Empty>
        </div>
      ) : (
        <div className="space-y-4">
          {(people.length > 6 || query) && (
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                className="field ps-9"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('Search people or gift ideas')}
                aria-label={t('Search people')}
              />
            </div>
          )}

          {!q && <GetInTouch people={people} today={today} onOpen={setEditing} />}

          {upcoming.length > 0 && (
            <section className="card p-2 md:p-3">
              <h3 className="flex items-center gap-1.5 px-2 pt-1 pb-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                <Cake size={13} /> {t('Upcoming birthdays')}
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {upcoming.map(({ person, next }) => (
                  <PersonRow key={person.id} person={person} next={next} today={today} onOpen={() => setEditing(person)} />
                ))}
              </ul>
            </section>
          )}

          {noBirthday.length > 0 && (
            <section className="card p-2 md:p-3">
              <h3 className="px-2 pt-1 pb-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                {t('No birthday saved')}
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {noBirthday.map((p) => (
                  <PersonRow key={p.id} person={p} today={today} onOpen={() => setEditing(p)} />
                ))}
              </ul>
            </section>
          )}

          {q && shown.length === 0 && <p className="py-6 text-center text-sm text-slate-400">{t('No one matches “{query}”.', { query: query.trim() })}</p>}
        </div>
      )}

      {editing && <PersonSheet person={editing === 'new' ? null : editing} today={today} onClose={() => setEditing(null)} />}
    </div>
  )
}

function PersonRow({ person, next, today, onOpen }: { person: Person; next?: NextBirthday; today: string; onOpen: () => void }) {
  const isToday = next?.days === 0
  const soon = next !== undefined && next.days <= 7
  const when = next ? formatDateFns(fromKey(next.date), next.date.slice(0, 4) === today.slice(0, 4) ? 'EEE d MMM' : 'EEE d MMM yyyy') : ''
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cx(
          'flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-start transition hover:bg-slate-50 dark:hover:bg-slate-800/60',
          isToday && 'bg-accent-50 dark:bg-accent-500/10',
        )}
      >
        <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold', avatarTone(person.name))}>
          {initials(person.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{person.name}</span>
          <span className="flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {next ? (
              <span className="truncate">
                {when}
                {next.turning ? ` · ${tn(next.turning, 'turning {n}', 'turning {n}')}` : ''}
              </span>
            ) : person.notes ? (
              <span className="truncate">{person.notes}</span>
            ) : null}
            {person.giftIdeas && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-amber-600 dark:text-amber-400" title={t('Gift ideas: {ideas}', { ideas: person.giftIdeas })}>
                <Gift size={12} />
                <span className="sr-only">{t('Has gift ideas')}</span>
              </span>
            )}
          </span>
        </span>
        {next && (
          <span
            className={cx(
              'shrink-0 text-sm tabular-nums',
              isToday
                ? 'font-semibold text-accent-600 dark:text-accent-400'
                : soon
                  ? 'font-medium text-accent-600 dark:text-accent-400'
                  : 'text-slate-400 dark:text-slate-500',
            )}
          >
            {birthdayWords(next.days)}
          </span>
        )}
      </button>
    </li>
  )
}

/* ---------- Add / edit ---------- */

function PersonSheet({ person, today, onClose }: { person: Person | null; today: string; onClose: () => void }) {
  const b = parseBirthday(person?.birthday)
  const [name, setName] = useState(person?.name ?? '')
  const [month, setMonth] = useState(b?.month ?? 0)
  const [day, setDay] = useState(b?.day ?? 0)
  const [year, setYear] = useState(person?.birthYear ? String(person.birthYear) : '')
  const [gifts, setGifts] = useState(person?.giftIdeas ?? '')
  const [notes, setNotes] = useState(person?.notes ?? '')
  const [phone, setPhone] = useState(person?.phone ?? '')
  const [every, setEvery] = useState(person?.contactEvery ?? 0)
  const [last, setLast] = useState(person?.lastContact ?? '')
  const months = useMemo(() => monthNames(), [])
  const known = CADENCES.map((c) => ({ days: c.days, label: t(c.label) }))
  const cadences = every && !CADENCES.some((c) => c.days === every) ? [...known, { days: every, label: cadenceWords(every) }] : known
  const touch = every ? touchState({ contactEvery: every, lastContact: last || undefined }, today) : null

  const thisYear = Number(today.slice(0, 4))
  const yearNum = year.trim() ? Number(year) : undefined
  const yearOk = yearNum === undefined || (Number.isInteger(yearNum) && yearNum >= 1900 && yearNum <= thisYear)
  const maxDay = month ? daysInMonth(month, yearOk && yearNum ? yearNum : undefined) : 31
  const dayValue = Math.min(day, maxDay)
  const birthdayOk = (month === 0 && dayValue === 0) || (month > 0 && dayValue > 0)
  const canSave = !!name.trim() && birthdayOk && yearOk

  const preview =
    month && dayValue && yearOk ? nextBirthday({ birthday: birthdayKey(month, dayValue), birthYear: yearNum }, today) : null

  async function save() {
    if (!canSave) return
    await savePerson(person?.id ?? null, {
      name,
      birthday: month && dayValue ? birthdayKey(month, dayValue) : undefined,
      birthYear: month && dayValue ? yearNum : undefined,
      giftIdeas: gifts,
      notes,
      phone,
      contactEvery: every || undefined,
      lastContact: every ? last || undefined : person?.lastContact,
    })
    onClose()
  }

  const year4 = (y: number) => formatNumber(y, { useGrouping: false })
  const previewWords = preview
    ? `${preview.turning ? tn(preview.turning, '{when}, turning {n}', '{when}, turning {n}', { when: birthdayWords(preview.days) }) : birthdayWords(preview.days)}${
        month === 2 && dayValue === 29 ? ` · ${t('celebrated on 28 Feb in non-leap years')}` : ''
      }`
    : ''

  return (
    <Sheet
      open
      onClose={onClose}
      title={person ? t('Edit person') : t('Add person')}
      footer={
        <>
          {person ? (
            <Button
              variant="danger"
              onClick={async () => {
                await removeWithUndo('people', person.id, t('Deleted {name}', { name: person.name }))
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" onClick={() => void save()} disabled={!canSave}>
            {person ? t('Save') : t('Add')}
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
        <Field label={t('Name')}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus={!person} placeholder={t('e.g. Alex')} />
        </Field>

        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Birthday')}</span>
          <div className="grid grid-cols-[1fr_5rem_6rem] gap-2">
            <select
              className="field"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              aria-label={t('Birthday month')}
            >
              <option value={0}>{t('Month')}</option>
              {months.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select className="field" value={dayValue} onChange={(e) => setDay(Number(e.target.value))} aria-label={t('Birthday day')}>
              <option value={0}>{t('Day')}</option>
              {Array.from({ length: maxDay }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {formatNumber(i + 1)}
                </option>
              ))}
            </select>
            <input
              className="field"
              inputMode="numeric"
              value={year}
              onChange={(e) => setYear(yearDigits(e.target.value))}
              placeholder={t('Year')}
              aria-label={t('Birth year (optional)')}
            />
          </div>
          <span className={cx('mt-1 block text-xs', !birthdayOk || !yearOk ? 'text-rose-600 dark:text-rose-400' : 'text-slate-400 dark:text-slate-500')}>
            {!yearOk
              ? t('Year should be between {min} and {max}.', { min: year4(1900), max: year4(thisYear) })
              : !birthdayOk
                ? t('Pick both a month and a day, or leave both empty.')
                : preview
                  ? previewWords
                  : t('Optional. Year too, if you want their age.')}
          </span>
        </div>

        <Field label={t('Phone')}>
          {/* Phone numbers read left to right in every language. */}
          <div className="relative" dir="ltr">
            <Phone size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="field ps-9" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t('Optional, for one-tap call and WhatsApp')} autoComplete="off" />
          </div>
        </Field>

        <div>
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Keep in touch')}</span>
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <select
              className="field"
              value={every}
              onChange={(e) => {
                const v = Number(e.target.value)
                setEvery(v)
                // Starting a rhythm: assume you've just been in touch unless you say otherwise.
                if (v && !every && !last) setLast(today)
              }}
              aria-label={t('How often to get in touch')}
            >
              <option value={0}>{t('No reminders')}</option>
              {cadences.map((c) => (
                <option key={c.days} value={c.days}>
                  {c.label}
                </option>
              ))}
            </select>
            {every > 0 && (
              <input className="field w-40" type="date" value={last} max={today} onChange={(e) => setLast(e.target.value)} aria-label={t('Last time you were in touch')} />
            )}
          </div>
          <span className="mt-1 block text-xs text-slate-400 dark:text-slate-500">
            {every && touch
              ? touch.overdue >= 0
                ? t('The date is when you last talked. Due now.')
                : t('The date is when you last talked. Next nudge {when}.', { when: dueWords(touch.overdue).toLowerCase() })
              : t('{app} nudges you when it’s time to call or message, e.g. a parent every week.', { app: APP_NAME })}
          </span>
        </div>

        <Field label={t('Gift ideas')}>
          <textarea className="field min-h-20 resize-y" rows={3} value={gifts} onChange={(e) => setGifts(e.target.value)} placeholder={t('Things they’d love')} />
        </Field>
        <Field label={t('Notes')}>
          <textarea className="field min-h-20 resize-y" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('Sizes, favourite things, kids’ names…')} />
        </Field>
      </form>
    </Sheet>
  )
}
