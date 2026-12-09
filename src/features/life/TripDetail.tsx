import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarDays, ChevronLeft, Clock, Copy, Luggage, NotebookPen, Pencil, Plane, Plus } from 'lucide-react'
import { useState } from 'react'
import { db } from '../../db'
import { Button, Card, IconButton, cx } from '../../components/ui'
import { toast } from '../../components/Toast'
import { t, tn } from '../../i18n'
import { formatDate, formatTime } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useNow, type Go } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import type { Flight, Trip } from '../../types'
import { FlightSheet } from './FlightSheet'
import { TripPlan } from './TripPlan'
import { TripSheet } from './TripSheet'
import { linkPackingList, makePackingList, setFlights, setTripNotes } from './tripStore'
import { defaultPacking, flightTitle, homeZone, isTimeZone, otherDay, phaseWords, sortFlights, timeIn, tripDates, tripPhase, zoneDiff, zoneDiffWords } from './trips'

function whenLocal(v: string | undefined): string {
  if (!v) return ''
  const [d, time] = [v.slice(0, 10), v.slice(11, 16)]
  const date = new Date(`${d}T12:00`)
  const day = isNaN(date.getTime()) ? d : formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' })
  return time ? t('{date}, {time}', { date: day, time: formatTime(time) }) : day
}

/** One trip: countdown, time there, flights, the plan, packing and notes. */
export function TripDetail({ trip, today, onBack, go }: { trip: Trip; today: string; onBack: () => void; go: Go }) {
  const now = useNow(30_000)
  const [profile] = useProfile()
  const [editing, setEditing] = useState(false)
  const [flight, setFlight] = useState<{ index: number | null } | null>(null)
  const phase = tripPhase(trip, today)
  const home = homeZone()
  const tz = isTimeZone(trip.timezone) ? trip.timezone : null
  const flights = sortFlights(trip.flights ?? [])

  const packing = useLiveQuery(async () => {
    if (!trip.packingListId) return null
    const [list, items] = await Promise.all([db.checklists.get(trip.packingListId), db.checklistItems.where('listId').equals(trip.packingListId).toArray()])
    return list ? { list, items } : null
  }, [trip.packingListId])
  const packingLists = useLiveQuery(() => db.checklists.filter((l) => l.kind === 'packing').toArray(), [])

  async function makeList() {
    const nights = Math.max(0, phase.length - 1)
    const abroad = (!!tz && tz !== home) || flights.length > 0
    const id = await makePackingList(trip, defaultPacking({ nights, abroad, flying: flights.length > 0, muslim: profile.faith === 'islam' }))
    haptic('success')
    toast(t('Packing list made. Change it however you like.'), { tone: 'success' })
    go('life', { tab: 'lists', list: id })
  }

  function copy(text: string) {
    void navigator.clipboard
      ?.writeText(text)
      .then(() => toast(t('Copied {text}', { text })))
      .catch(() => toast(t('Couldn’t copy'), { tone: 'error' }))
  }

  const packedCount = packing ? packing.items.filter((i) => i.done).length : 0

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Button size="sm" variant="ghost" onClick={onBack} className="-ms-2">
          <ChevronLeft size={16} className="rtl:-scale-x-100" /> {t('Trips')}
        </Button>
        <span className="ms-auto" />
        <IconButton label={t('Edit trip')} onClick={() => setEditing(true)}>
          <Pencil size={16} />
        </IconButton>
      </div>

      <div className="card mb-4 flex items-start gap-3 p-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-500 text-white">
          <Plane size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg leading-tight font-semibold">{trip.name || trip.destination}</h2>
          <p className="truncate text-sm text-slate-500 dark:text-slate-400">
            {trip.name && trip.name !== trip.destination ? `${trip.destination} · ` : ''}
            {tripDates(trip, Number(today.slice(0, 4)))} · {tn(phase.length, '{n} day', '{n} days')}
          </p>
        </div>
        <span className={cx('shrink-0 text-end text-sm font-semibold', phase.phase === 'past' ? 'text-slate-400' : 'text-accent-600 dark:text-accent-400')}>{phaseWords(phase)}</span>
      </div>

      <div className="grid gap-4 md:grid-cols-2 md:items-start">
        <div className="space-y-4">
          {tz && (
            <Card title={t('Time there')} icon={<Clock size={15} className="text-violet-500" />}>
              <p className="text-3xl font-semibold tracking-tight tabular-nums">
                {timeIn(tz, now)}
                {otherDay(tz, home, now) && <span className="ms-2 text-base font-normal text-slate-500">{otherDay(tz, home, now)}</span>}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {zoneDiffWords(zoneDiff(tz, home, now))} · {tz.replace(/_/g, ' ')}
              </p>
            </Card>
          )}

          <Card
            title={t('Flights')}
            icon={<Plane size={15} className="text-sky-500" />}
            action={
              <Button size="sm" onClick={() => setFlight({ index: null })}>
                <Plus size={14} /> {t('Add')}
              </Button>
            }
          >
            {flights.length === 0 ? (
              <p className="text-sm text-slate-400">{t('No flights. Add them for check-in and flight-day reminders.')}</p>
            ) : (
              <ul className="space-y-2">
                {flights.map((f, i) => (
                  <li key={i} className="rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
                    <button type="button" className="w-full text-start" onClick={() => setFlight({ index: (trip.flights ?? []).indexOf(f) })}>
                      <span className="block font-medium">{flightTitle(f)}</span>
                      <span className="block text-sm text-slate-500 dark:text-slate-400">
                        {f.departs ? t('Leaves {when}', { when: whenLocal(f.departs) }) : t('No time yet')}
                        {f.arrives ? ` · ${t('lands {when}', { when: f.arrives.slice(0, 10) === f.departs?.slice(0, 10) ? formatTime(f.arrives.slice(11, 16)) : whenLocal(f.arrives) })}` : ''}
                      </span>
                    </button>
                    {(f.booking || f.seat) && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {f.booking && (
                          <button type="button" onClick={() => copy(f.booking!)} className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 text-xs font-medium shadow-sm dark:bg-slate-900" title={t('Copy booking reference')}>
                            {t('Booking {code}', { code: f.booking })} <Copy size={11} className="text-slate-400" />
                          </button>
                        )}
                        {f.seat && <span className="rounded-md bg-white px-2 py-0.5 text-xs font-medium shadow-sm dark:bg-slate-900">{t('Seat {seat}', { seat: f.seat })}</span>}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t('Packing')} icon={<Luggage size={15} className="text-amber-500" />}>
            {packing ? (
              <div>
                <div className="mb-1 flex items-baseline justify-between text-sm">
                  <span className="truncate font-medium">{packing.list.name}</span>
                  <span className="shrink-0 text-slate-500 tabular-nums">
                    {t('{packed} of {total} packed', { packed: packedCount, total: packing.items.length })}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-amber-500 transition-all" style={{ width: `${packing.items.length ? (packedCount / packing.items.length) * 100 : 0}%` }} />
                </div>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => go('life', { tab: 'lists', list: packing.list.id })}>
                    {t('Open list')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void linkPackingList(trip.id, undefined)}>
                    {t('Unlink')}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-sm text-slate-500 dark:text-slate-400">{t('Start from a list sized to this trip, then change it however you like.')}</p>
                <Button size="sm" variant="primary" onClick={() => void makeList()}>
                  <Luggage size={14} /> {t('Make a packing list')}
                </Button>
                {!!packingLists?.length && (
                  <select
                    className="field mt-1"
                    value=""
                    aria-label={t('Use a packing list you already have')}
                    onChange={(e) => e.target.value && void linkPackingList(trip.id, e.target.value)}
                  >
                    <option value="">{t('Or use a list you have…')}</option>
                    {packingLists.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </Card>

          <NotesCard trip={trip} />
        </div>

        <Card title={t('Day by day')} icon={<CalendarDays size={15} className="text-emerald-500" />}>
          <TripPlan trip={trip} today={today} />
        </Card>
      </div>

      {editing && <TripSheet trip={trip} today={today} onClose={() => setEditing(false)} onSaved={() => undefined} onDeleted={onBack} />}
      {flight && (
        <FlightSheet
          flight={flight.index !== null ? (trip.flights ?? [])[flight.index] ?? null : null}
          onSave={(f: Flight) => {
            const list = [...(trip.flights ?? [])]
            if (flight.index !== null) list[flight.index] = f
            else list.push(f)
            void setFlights(trip.id, list)
          }}
          onDelete={
            flight.index !== null
              ? () => {
                  const i = flight.index!
                  const before = trip.flights ?? []
                  void setFlights(
                    trip.id,
                    before.filter((_, k) => k !== i),
                  )
                  haptic('warning')
                  toast(t('Flight removed'), { undo: () => setFlights(trip.id, before) })
                }
              : undefined
          }
          onClose={() => setFlight(null)}
        />
      )}
    </div>
  )
}

function NotesCard({ trip }: { trip: Trip }) {
  const [draft, setDraft] = useState(trip.notes ?? '')
  const [seen, setSeen] = useState(trip.notes ?? '')
  if ((trip.notes ?? '') !== seen) {
    setSeen(trip.notes ?? '')
    setDraft(trip.notes ?? '')
  }
  return (
    <Card title={t('Notes')} icon={<NotebookPen size={15} className="text-slate-400" />}>
      <textarea
        className="field min-h-24 resize-y"
        rows={4}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== (trip.notes ?? '') && void setTripNotes(trip.id, draft)}
        placeholder={t('Hotel address, who’s picking you up, things to try…')}
        aria-label={t('Trip notes')}
      />
    </Card>
  )
}
