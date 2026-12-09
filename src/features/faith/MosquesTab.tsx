import { formatDistanceStrict } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { Bell, Landmark, Loader2, MapPin, Navigation, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Card, Empty, Field, Segmented } from '../../components/ui'
import { db, setSetting } from '../../db'
import { haptic } from '../../lib/haptics'
import { useNow, useOnline, useSetting, type Go } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from '../../lib/prayer'
import { useProfile } from '../../lib/profile'
import { DEFAULT_FAITH_REMINDERS, FAITH_REMINDERS_KEY, type FaithReminderPrefs } from './faithReminders'
import { MOSQUES_KEY, RADII, cacheFits, findMosques, formatDistance, isApple, mapsUrl, radiusLabel, usesMiles, type MosqueCache, type Radius } from './mosques'
import { ReminderNote, ToggleLine } from './ReminderNote'

const STALE_MS = 30 * 86_400_000

/** Mosques near the prayer location (OpenStreetMap), nearest first, plus the Jumu'ah reminder. */
export function MosquesTab({ go }: { go: Go }) {
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const [profile] = useProfile()
  const miles = usesMiles(profile.country)
  const online = useOnline()
  const now = useNow(60_000).getTime()
  const cache = useLiveQuery(() => db.kv.get(MOSQUES_KEY).then((r) => (r?.value as MosqueCache | undefined) ?? null), [])
  const [radius, setRadius] = useState<Radius | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tried = useRef(new Set<string>())

  const located = hasLocation(prayer)
  const r: Radius = radius ?? ((cache && (RADII as readonly number[]).includes(cache.radius) ? cache.radius : 2000) as Radius)
  const fits = located && cacheFits(cache, prayer.lat!, prayer.lng!, r)

  const search = useCallback(async () => {
    if (!hasLocation(prayer)) return
    setBusy(true)
    setError('')
    try {
      const items = await findMosques(prayer.lat, prayer.lng, r)
      await setSetting(MOSQUES_KEY, { lat: prayer.lat, lng: prayer.lng, radius: r, at: Date.now(), items } satisfies MosqueCache)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t search just now.')
    } finally {
      setBusy(false)
    }
  }, [prayer, r])

  // Search by itself the first time (or for a new place or radius), once per visit.
  const needed = located && cache !== undefined && (!fits || now - cache!.at > STALE_MS)
  const key = located ? `${prayer.lat},${prayer.lng},${r}` : ''
  useEffect(() => {
    if (!needed || !online || tried.current.has(key)) return
    tried.current.add(key)
    void search()
  }, [needed, online, key, search])

  if (!located) {
    return (
      <div className="grid gap-4">
        <Empty icon={<Landmark size={36} />} title="Set your location first">
          Mosques are found near your prayer location.
          <div className="mt-4">
            <Button variant="primary" onClick={() => go('settings', { focus: 'location' })}>
              <MapPin size={15} /> Set location
            </Button>
          </div>
        </Empty>
        <JumuahCard />
      </div>
    )
  }

  const items = fits ? cache!.items : []
  const apple = isApple()

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_20rem] md:items-start">
      <Card
        title={prayer.place ? `Near ${prayer.place}` : 'Nearby mosques'}
        icon={<Landmark size={16} className="text-violet-500" />}
        action={
          <Button size="sm" variant="ghost" className="-mr-2" disabled={busy || !online} onClick={() => void search()} aria-label="Search again">
            {busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          </Button>
        }
      >
        <Segmented
          value={String(r)}
          onChange={(v) => {
            haptic()
            setRadius(Number(v) as Radius)
          }}
          options={RADII.map((x) => ({ value: String(x), label: `Within ${radiusLabel(x, miles)}` }))}
        />

        <div className="mt-3">
          {busy && !items.length ? (
            <p className="flex items-center gap-2 py-6 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 size={16} className="animate-spin" /> Looking on OpenStreetMap…
            </p>
          ) : items.length ? (
            <ul className="-mx-2 divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((m) => (
                <li key={m.id}>
                  <a
                    href={mapsUrl(m, apple)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => haptic()}
                    className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{m.name}</span>
                      {m.address && <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{m.address}</span>}
                    </span>
                    <span className="shrink-0 text-sm text-slate-500 tabular-nums dark:text-slate-400">{formatDistance(m.distance, miles)}</span>
                    <Navigation size={16} className="shrink-0 text-accent-600 dark:text-accent-400" aria-label="Open in Maps" />
                  </a>
                </li>
              ))}
            </ul>
          ) : fits && !error ? (
            <p className="py-6 text-sm text-slate-500 dark:text-slate-400">
              No mosques mapped within {radiusLabel(r, miles)} on OpenStreetMap. Try a wider search.
            </p>
          ) : !online && !error ? (
            <p className="py-6 text-sm text-slate-500 dark:text-slate-400">You’re offline. Mosques show here once you’ve searched with the internet.</p>
          ) : null}
          {error && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-rose-600 dark:text-rose-400">
              <span>{error}</span>
              <Button size="sm" variant="ghost" disabled={busy || !online} onClick={() => void search()}>
                Try again
              </Button>
            </div>
          )}
        </div>

        <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
          {fits && `Updated ${formatDistanceStrict(cache!.at, now, { addSuffix: true })}. `}
          Tap one to open it in Maps. Map data © OpenStreetMap contributors.
        </p>
      </Card>

      <JumuahCard />
    </div>
  )
}

function JumuahCard() {
  const [prefs, update] = usePref<FaithReminderPrefs>(FAITH_REMINDERS_KEY, DEFAULT_FAITH_REMINDERS)
  const on = !!prefs.jumuah
  return (
    <Card title="Jumu’ah" icon={<Bell size={16} className="text-rose-500" />}>
      <div className="space-y-3">
        <ToggleLine title="Friday reminder" desc="A nudge to head to the mosque" checked={on} onChange={(v) => void update({ jumuah: v ? '12:00' : '' })} />
        {on && (
          <Field label="Remind me at" hint="Set it a little before the khutbah at your mosque.">
            <input type="time" className="field" value={prefs.jumuah} onChange={(e) => e.target.value && void update({ jumuah: e.target.value })} />
          </Field>
        )}
        <ReminderNote />
      </div>
    </Card>
  )
}
