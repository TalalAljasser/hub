import { MapPin, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Field, Sheet } from '../../components/ui'
import { removeWithUndo } from '../../components/Toast'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import type { Trip } from '../../types'
import { searchPlaces, type Place } from './places'
import { saveTrip } from './tripStore'
import { homeZone, isTimeZone, timeIn, zoneDiff, zoneDiffWords } from './trips'

function allZones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone')
  } catch {
    return []
  }
}

/** Add or change a trip's basics: where, when, and the time zone there. */
export function TripSheet({ trip, today, onClose, onSaved, onDeleted }: { trip: Trip | null; today: string; onClose: () => void; onSaved: (id: string) => void; onDeleted?: () => void }) {
  const [destination, setDestination] = useState(trip?.destination ?? '')
  const [name, setName] = useState(trip && trip.name !== trip.destination ? trip.name : '')
  const [start, setStart] = useState(trip?.start ?? today)
  const [end, setEnd] = useState(trip?.end ?? today)
  const [timezone, setTimezone] = useState(trip?.timezone ?? '')
  const [places, setPlaces] = useState<{ q: string; list: Place[] }>({ q: '', list: [] })
  const [typing, setTyping] = useState(false)
  const zones = useMemo(() => allZones(), [])
  const q = destination.trim()

  // Suggest places (and so their time zone) as you type the destination.
  useEffect(() => {
    if (!typing || q.length < 2 || !navigator.onLine) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      searchPlaces(q, ctrl.signal)
        .then((list) => setPlaces({ q, list }))
        .catch(() => setPlaces({ q, list: [] }))
    }, 350)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [q, typing])

  const tzOk = !timezone || isTimeZone(timezone)
  const canSave = !!q && !!start && tzOk
  const suggestions = typing && places.q === q ? places.list : []
  const whereTo = useRef<HTMLInputElement>(null)
  const home = homeZone()
  const [now] = useState(() => new Date())

  function pick(p: Place) {
    haptic()
    setDestination(p.label)
    if (p.timezone && isTimeZone(p.timezone)) setTimezone(p.timezone)
    setTyping(false)
    // The chosen button is about to go: keep a keyboard user's place.
    whereTo.current?.focus()
  }

  async function save() {
    if (!canSave) return
    const id = await saveTrip(trip?.id ?? null, { destination: q, name, start, end: end < start ? start : end, timezone: timezone || undefined, notes: trip?.notes })
    haptic('success')
    onSaved(id)
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={trip ? t('Edit trip') : t('New trip')}
      footer={
        <>
          {trip ? (
            <Button
              variant="danger"
              onClick={async () => {
                await removeWithUndo('trips', trip.id, t('Deleted the trip to {place}', { place: trip.destination || trip.name }))
                onDeleted?.()
                onClose()
              }}
            >
              <Trash2 size={16} /> {t('Delete')}
            </Button>
          ) : (
            <span />
          )}
          <Button variant="primary" disabled={!canSave} onClick={() => void save()}>
            {trip ? t('Save') : t('Add trip')}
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
        {/* Hidden only when focus leaves both the box and the list, so Tab can reach a suggestion. */}
        <div
          className="relative"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTyping(false)
          }}
        >
          <Field label={t('Where to')}>
            <input
              ref={whereTo}
              className="field"
              value={destination}
              onChange={(e) => {
                setDestination(e.target.value)
                setTyping(true)
              }}
              placeholder={t('City, e.g. Lisbon')}
              autoFocus={!trip}
              autoComplete="off"
            />
          </Field>
          {suggestions.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-10 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-800">
              {suggestions.map((p) => (
                <li key={`${p.label}|${p.region}`}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(p)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm hover:bg-slate-50 dark:hover:bg-slate-700/60"
                  >
                    <MapPin size={14} className="shrink-0 text-slate-400" />
                    <span className="min-w-0 flex-1 truncate">
                      {p.label}
                      {p.region && <span className="text-slate-400"> · {p.region}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Leaving')}>
            <input
              className="field"
              type="date"
              value={start}
              onChange={(e) => {
                setStart(e.target.value)
                if (e.target.value && end < e.target.value) setEnd(e.target.value)
              }}
            />
          </Field>
          <Field label={t('Back')}>
            <input className="field" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>

        <Field
          label={t('Time zone there')}
          hint={
            !tzOk
              ? t('Pick a time zone from the list, e.g. {zone}.', { zone: 'Europe/Lisbon' })
              : timezone
                ? t('{time} there now · {diff}', { time: timeIn(timezone, now), diff: zoneDiffWords(zoneDiff(timezone, home, now)) })
                : t('Filled in when you pick a place above. Leave empty if it’s the same as home.')
          }
        >
          <input className="field" list="trip-zones" value={timezone} onChange={(e) => setTimezone(e.target.value.trim())} placeholder={t('e.g. {example}', { example: 'Asia/Dubai' })} autoComplete="off" />
          <datalist id="trip-zones">
            {zones.map((z) => (
              <option key={z} value={z} />
            ))}
          </datalist>
        </Field>

        <Field label={t('Name (optional)')}>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Alex’s wedding')} />
        </Field>
      </form>
    </Sheet>
  )
}
