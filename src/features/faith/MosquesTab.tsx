import { useLiveQuery } from 'dexie-react-hooks'
import { Bell, Landmark, Loader2, MapPin, Navigation, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Card, Empty, Field, Segmented } from '../../components/ui'
import { db, setSetting } from '../../db'
import { LOCALE, t } from '../../i18n'
import { haptic } from '../../lib/haptics'
import { useNow, useOnline, type Go } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { hasLocation } from '../../lib/prayer'
import { useProfile } from '../../lib/profile'
import { useLocation } from '../profile/useLocation'
import { DEFAULT_FAITH_REMINDERS, FAITH_REMINDERS_KEY, type FaithReminderPrefs } from './faithReminders'
import { MOSQUES_KEY, RADII, cacheFits, findMosques, formatDistance, isApple, mapsUrl, radiusLabel, usesMiles, type MosqueCache, type Radius } from './mosques'
import { ReminderNote, ToggleLine } from './ReminderNote'

const STALE_MS = 30 * 86_400_000

/** "3 days ago", like date-fns' formatDistanceStrict with a suffix, in the app's language. */
function timeAgo(at: number, now: number): string {
  const secs = Math.round((at - now) / 1000)
  const mins = Math.abs(secs) / 60
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'always' })
  if (mins < 1) return rtf.format(secs, 'second')
  if (mins < 60) return rtf.format(Math.round(secs / 60), 'minute')
  if (mins < 1440) return rtf.format(Math.round(secs / 3600), 'hour')
  if (mins < 43200) return rtf.format(Math.round(secs / 86400), 'day')
  if (mins < 525600) return rtf.format(Math.round(secs / 2592000), 'month')
  return rtf.format(Math.round(secs / 31536000), 'year')
}

/** Mosques near the prayer location (OpenStreetMap), nearest first, plus the Jumu'ah reminder. */
export function MosquesTab({ go }: { go: Go }) {
  const { settings: prayer, located } = useLocation()
  const [profile] = useProfile()
  const miles = usesMiles(profile.country)
  const online = useOnline()
  const now = useNow(60_000).getTime()
  const cache = useLiveQuery(() => db.kv.get(MOSQUES_KEY).then((r) => (r?.value as MosqueCache | undefined) ?? null), [])
  const [radius, setRadius] = useState<Radius | null>(null)
  // The search running and the one that failed, each for one place and radius.
  const [running, setRunning] = useState<{ key: string; id: number } | null>(null)
  const [failed, setFailed] = useState<{ key: string; text: string } | null>(null)
  const tried = useRef('')
  // Only the latest search may save or report: an earlier one can answer last.
  const latest = useRef(0)

  const r: Radius = radius ?? ((cache && (RADII as readonly number[]).includes(cache.radius) ? cache.radius : 2000) as Radius)
  const fits = located && cacheFits(cache, prayer.lat!, prayer.lng!, r)
  const key = located ? `${prayer.lat},${prayer.lng},${r}` : ''
  const busy = running?.key === key
  const error = failed?.key === key ? failed.text : ''

  const search = useCallback(async () => {
    if (!hasLocation(prayer)) return
    const mine = ++latest.current
    setRunning({ key, id: mine })
    setFailed(null)
    try {
      const items = await findMosques(prayer.lat, prayer.lng, r)
      if (latest.current !== mine) return
      await setSetting(MOSQUES_KEY, { lat: prayer.lat, lng: prayer.lng, radius: r, at: Date.now(), items } satisfies MosqueCache)
    } catch (e) {
      if (latest.current !== mine) return
      setFailed({ key, text: e instanceof Error ? e.message : t('Couldn’t search just now.') })
    } finally {
      setRunning((v) => (v?.id === mine ? null : v))
    }
  }, [prayer, r, key])

  // Search by itself the first time (or for a new place or radius).
  const needed = located && cache !== undefined && (!fits || now - cache!.at > STALE_MS)
  // A new place or radius: whatever is still running was for the old one.
  useEffect(() => {
    latest.current++
    tried.current = ''
  }, [key])
  useEffect(() => {
    if (!needed || !online || tried.current === key) return
    tried.current = key
    void search()
  }, [needed, online, key, search])

  if (!located) {
    return (
      <div className="grid gap-4">
        <Empty icon={<Landmark size={36} />} title={t('Set your location first')}>
          {t('Mosques are found near your prayer location.')}
          <div className="mt-4">
            <Button variant="primary" onClick={() => go('settings', { focus: 'location' })}>
              <MapPin size={15} /> {t('Set location')}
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
        title={prayer.place ? t('Near {place}', { place: prayer.place }) : t('Nearby mosques')}
        icon={<Landmark size={16} className="text-violet-500" />}
        action={
          <Button size="sm" variant="ghost" className="-me-2" disabled={busy || !online} onClick={() => void search()} aria-label={t('Search again')}>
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
          options={RADII.map((x) => ({ value: String(x), label: t('Within {distance}', { distance: radiusLabel(x, miles) }) }))}
        />

        <div className="mt-3">
          {busy && !items.length ? (
            <p className="flex items-center gap-2 py-6 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 size={16} className="animate-spin" /> {t('Looking on OpenStreetMap…')}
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
                    <Navigation size={16} className="shrink-0 text-accent-600 dark:text-accent-400" aria-label={t('Open in Maps')} />
                  </a>
                </li>
              ))}
            </ul>
          ) : fits && !error ? (
            <p className="py-6 text-sm text-slate-500 dark:text-slate-400">
              {t('No mosques mapped within {distance} on OpenStreetMap. Try a wider search.', { distance: radiusLabel(r, miles) })}
            </p>
          ) : !online && !error ? (
            <p className="py-6 text-sm text-slate-500 dark:text-slate-400">{t('You’re offline. Mosques show here once you’ve searched with the internet.')}</p>
          ) : null}
          {error && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-rose-600 dark:text-rose-400">
              <span>{error}</span>
              <Button size="sm" variant="ghost" disabled={busy || !online} onClick={() => void search()}>
                {t('Try again')}
              </Button>
            </div>
          )}
        </div>

        <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">
          {fits && `${t('Updated {when}.', { when: timeAgo(cache!.at, now) })} `}
          {t('Tap one to open it in Maps. Map data © OpenStreetMap contributors.')}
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
    <Card title={t('Jumu’ah')} icon={<Bell size={16} className="text-rose-500" />}>
      <div className="space-y-3">
        <ToggleLine title={t('Friday reminder')} desc={t('A nudge to head to the mosque')} checked={on} onChange={(v) => void update({ jumuah: v ? '12:00' : '' })} />
        {on && (
          <Field label={t('Remind me at')} hint={t('Set it a little before the khutbah at your mosque.')}>
            <input type="time" className="field" value={prefs.jumuah} onChange={(e) => e.target.value && void update({ jumuah: e.target.value })} />
          </Field>
        )}
        <ReminderNote />
      </div>
    </Card>
  )
}
