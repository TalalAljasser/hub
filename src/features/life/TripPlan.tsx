import { parse } from 'date-fns'
import { MapPin, Plane, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, Field, Sheet, cx } from '../../components/ui'
import { formatDateFns, t } from '../../i18n'
import { formatTime } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { Trip, TripStop } from '../../types'
import { restoreStop, setPlan } from './tripStore'
import { flightTitle, sortFlights, tripDays } from './trips'

const dayLabel = (key: string) => formatDateFns(parse(key, 'yyyy-MM-dd', new Date()), 'EEE d MMM')

/** The trip day by day: what's planned (and the flights) on each day. */
export function TripPlan({ trip, today }: { trip: Trip; today: string }) {
  const [editing, setEditing] = useState<{ index: number | null; date: string } | null>(null)
  const days = tripDays(trip)
  const plan = trip.plan ?? []
  const flights = sortFlights(trip.flights ?? [])

  return (
    <div>
      <ol className="space-y-3">
        {days.map((day, n) => {
          const stops = plan.map((s, index) => ({ s, index })).filter(({ s }) => s.date === day)
          const flightsToday = flights.filter((f) => f.departs?.slice(0, 10) === day)
          return (
            <li key={day} className={cx('rounded-xl border px-3 py-2', day === today ? 'border-accent-300 bg-accent-50/50 dark:border-accent-500/40 dark:bg-accent-500/10' : 'border-slate-100 dark:border-slate-800')}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">
                  {dayLabel(day)} <span className="font-normal text-slate-400">· {t('Day {n}', { n: n + 1 })}</span>
                </h4>
                <button
                  type="button"
                  onClick={() => setEditing({ index: null, date: day })}
                  className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-accent-600 hover:bg-accent-50 dark:text-accent-400 dark:hover:bg-accent-500/10"
                  aria-label={t('Add to {day}', { day: dayLabel(day) })}
                >
                  <Plus size={13} /> {t('Add')}
                </button>
              </div>
              {flightsToday.length === 0 && stops.length === 0 ? (
                <p className="pb-1 text-xs text-slate-400 dark:text-slate-500">{t('Nothing planned yet.')}</p>
              ) : (
                <ul className="mt-1 space-y-0.5 pb-1">
                  {flightsToday.map((f, i) => (
                    <li key={`f${i}`} className="flex items-baseline gap-2 text-sm text-slate-600 dark:text-slate-300">
                      <span className="w-14 shrink-0 text-xs text-slate-400 tabular-nums">{f.departs ? formatTime(f.departs.slice(11, 16)) : ''}</span>
                      <Plane size={13} className="shrink-0 self-center text-sky-500" />
                      <span className="min-w-0 truncate">{flightTitle(f)}</span>
                    </li>
                  ))}
                  {stops.map(({ s, index }) => (
                    <li key={index}>
                      <button type="button" onClick={() => setEditing({ index, date: day })} className="-mx-1 flex w-full items-baseline gap-2 rounded-md px-1 py-0.5 text-start text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <span className="w-14 shrink-0 text-xs text-slate-400 tabular-nums">{s.time ? formatTime(s.time) : ''}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block">{s.title}</span>
                          {(s.place || s.notes) && (
                            <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                              {s.place && (
                                <>
                                  <MapPin size={11} className="me-0.5 inline" />
                                  {s.place}
                                </>
                              )}
                              {s.place && s.notes ? ' · ' : ''}
                              {s.notes}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ol>
      {plan.some((s) => !days.includes(s.date)) && (
        <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-3 py-2 dark:border-slate-700">
          <h4 className="text-sm font-semibold">{t('Outside the trip’s dates')}</h4>
          <ul className="mt-1 pb-1">
            {plan.map((s, index) =>
              days.includes(s.date) ? null : (
                <li key={index}>
                  <button type="button" onClick={() => setEditing({ index, date: days[0] })} className="-mx-1 flex w-full items-baseline gap-2 rounded-md px-1 py-0.5 text-start text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <span className="w-14 shrink-0 text-xs text-slate-400">{dayLabel(s.date)}</span>
                    <span className="min-w-0 flex-1 truncate">{s.title}</span>
                  </button>
                </li>
              ),
            )}
          </ul>
        </div>
      )}
      {editing && (
        <StopSheet
          stop={editing.index !== null ? plan[editing.index] : null}
          date={editing.date}
          days={days}
          onSave={(s) => {
            const next = [...plan]
            if (editing.index !== null) next[editing.index] = s
            else next.push(s)
            void setPlan(trip.id, next)
          }}
          onDelete={
            editing.index !== null
              ? () => {
                  const i = editing.index!
                  const removed = plan[i]
                  void setPlan(
                    trip.id,
                    plan.filter((_, k) => k !== i),
                  )
                  haptic('warning')
                  toast(t('Removed from the plan'), { undo: () => restoreStop(trip.id, removed) })
                }
              : undefined
          }
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function StopSheet({ stop, date, days, onSave, onDelete, onClose }: { stop: TripStop | null; date: string; days: string[]; onSave: (s: TripStop) => void; onDelete?: () => void; onClose: () => void }) {
  const [day, setDay] = useState(stop && days.includes(stop.date) ? stop.date : date)
  const [time, setTime] = useState(stop?.time ?? '')
  const [title, setTitle] = useState(stop?.title ?? '')
  const [place, setPlace] = useState(stop?.place ?? '')
  const [notes, setNotes] = useState(stop?.notes ?? '')

  function save() {
    if (!title.trim()) return
    haptic('success')
    onSave({ date: day, time: time || undefined, title: title.trim(), place: place.trim() || undefined, notes: notes.trim() || undefined })
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={stop ? t('Edit plan') : t('Add to the plan')}
      footer={
        <>
          {onDelete ? (
            <Button
              variant="danger"
              onClick={() => {
                onDelete()
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Remove')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" disabled={!title.trim()} onClick={save}>
            {stop ? t('Save') : t('Add')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <Field label={t('What')}>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('e.g. Louvre, dinner with Alex')} autoFocus={!stop} />
        </Field>
        <div className="grid grid-cols-[1fr_8rem] gap-3">
          <Field label={t('Day')}>
            <select className="field" value={day} onChange={(e) => setDay(e.target.value)}>
              {days.map((d, i) => (
                <option key={d} value={d}>
                  {dayLabel(d)} · {t('Day {n}', { n: i + 1 })}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Time')}>
            <input className="field" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
        </div>
        <Field label={t('Where')}>
          <input className="field" value={place} onChange={(e) => setPlace(e.target.value)} placeholder={t('Address or place (optional)')} />
        </Field>
        <Field label={t('Notes')}>
          <textarea className="field min-h-16 resize-y" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('Tickets, opening hours… (optional)')} />
        </Field>
      </form>
    </Sheet>
  )
}
