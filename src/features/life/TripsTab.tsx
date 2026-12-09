import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, Clock, Plane, Plus } from 'lucide-react'
import { useState } from 'react'
import { db } from '../../db'
import { Button, Empty, PageHeader, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import { useNow, type Go } from '../../lib/hooks'
import type { Trip } from '../../types'
import { TripDetail } from './TripDetail'
import { TripSheet } from './TripSheet'
import { homeZone, isTimeZone, phaseWords, timeIn, tripDates, tripPhase, zoneDiff, zoneDiffWords } from './trips'
import { TabSkeleton } from '../help/Loading'

/** Life → Trips: upcoming trips with countdowns, and each trip's flights, plan and packing. */
export function TripsTab({ today, tripId, onOpen, go }: { today: string; tripId: string | null; onOpen: (id: string | null) => void; go: Go }) {
  const trips = useLiveQuery(() => db.trips.orderBy('start').toArray(), [])
  const [adding, setAdding] = useState(false)
  const [showPast, setShowPast] = useState(false)

  if (!trips) return <TabSkeleton grid />
  const current = tripId ? trips.find((x) => x.id === tripId) : undefined
  if (current) return <TripDetail trip={current} today={today} onBack={() => onOpen(null)} go={go} />

  const upcoming = trips.filter((x) => (x.end || x.start) >= today)
  const past = trips.filter((x) => (x.end || x.start) < today).reverse()
  const next = upcoming[0]

  return (
    <div>
      <PageHeader
        subtitle={next ? t('{place}: {when}', { place: next.destination || next.name, when: phaseWords(tripPhase(next, today)).toLowerCase() }) : t('Flights, plans and packing for each trip')}
        action={
          <Button variant="primary" size="sm" className="shrink-0" onClick={() => setAdding(true)}>
            <Plus size={15} /> {t('Add')}
          </Button>
        }
      />

      {upcoming.length === 0 ? (
        <div className="card">
          <Empty icon={<Plane size={40} />} title={t('No trips coming up')}>
            {t('Add one with its dates. {app} counts down, shows the time there, makes a packing list and reminds you to pack and check in.', { app: APP_NAME })}
          </Empty>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {upcoming.map((x) => (
            <TripCard key={x.id} trip={x} today={today} onOpen={() => onOpen(x.id)} />
          ))}
        </ul>
      )}

      {past.length > 0 && (
        <section className="mt-5">
          <button
            type="button"
            onClick={() => setShowPast((v) => !v)}
            aria-expanded={showPast}
            className="flex items-center gap-1 px-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500"
          >
            {t('Past trips · {n}', { n: past.length })}
            <ChevronDown size={14} className={cx('transition', showPast && 'rotate-180')} />
          </button>
          {showPast && (
            <ul className="mt-2 grid gap-3 md:grid-cols-2">
              {past.map((x) => (
                <TripCard key={x.id} trip={x} today={today} onOpen={() => onOpen(x.id)} />
              ))}
            </ul>
          )}
        </section>
      )}

      {adding && <TripSheet trip={null} today={today} onClose={() => setAdding(false)} onSaved={(id) => onOpen(id)} />}
    </div>
  )
}

function TripCard({ trip, today, onOpen }: { trip: Trip; today: string; onOpen: () => void }) {
  const now = useNow(60_000)
  const phase = tripPhase(trip, today)
  const home = homeZone()
  const tz = isTimeZone(trip.timezone) ? trip.timezone : null
  const diff = tz ? zoneDiff(tz, home, now) : 0
  return (
    <li>
      <button
        type="button"
        onClick={() => {
          haptic()
          onOpen()
        }}
        className="card flex w-full items-start gap-3 p-4 text-start transition hover:border-slate-300 active:scale-[0.99] dark:hover:border-slate-700"
      >
        <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white', phase.phase === 'past' ? 'bg-slate-400' : 'bg-sky-500')}>
          <Plane size={19} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{trip.name || trip.destination}</span>
          <span className="block truncate text-sm text-slate-500 dark:text-slate-400">
            {trip.name && trip.name !== trip.destination ? `${trip.destination} · ` : ''}
            {tripDates(trip, Number(today.slice(0, 4)))}
          </span>
          {tz && diff !== 0 && phase.phase !== 'past' && (
            <span className="mt-1 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
              <Clock size={12} /> {t('{time} there · {diff}', { time: timeIn(tz, now), diff: zoneDiffWords(diff) })}
            </span>
          )}
        </span>
        <span
          className={cx(
            'shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium',
            phase.phase === 'now'
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
              : phase.phase === 'upcoming'
                ? 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                : 'text-slate-400',
          )}
        >
          {phaseWords(phase)}
        </span>
      </button>
    </li>
  )
}
