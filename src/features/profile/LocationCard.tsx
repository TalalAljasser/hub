import { MapPin, Navigation } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, Field, Segmented, Sheet } from '../../components/ui'
import { toast } from '../../components/Toast'
import { t } from '../../i18n'
import { formatClock } from '../../lib/dates'
import { useNow, useSetting } from '../../lib/hooks'
import { DEFAULT_PRAYER, METHODS, hasLocation, prayerTimesFor, type MethodKey, type PrayerSettings } from '../../lib/prayer'
import { useProfile } from '../../lib/profile'
import { homeOf, locatedHome } from './actions'
import { setHome, setHomeByName } from './location'
import { typedCoordinate } from './places'
import { PlacePicker, PlaceText } from './PlacePicker'
import { useLocation } from './useLocation'

/**
 * Settings → You → Location: where you live, the one location weather, rain alerts and
 * prayer times use. It's in the profile, so it's the same on every device. With Faith on,
 * also this device's calculation method and Asr time, and today's prayer times.
 */
export function LocationCard() {
  const [p, setP] = useProfile()
  // Only the method and Asr time are changed here; the location itself is the profile's.
  const [, setDevice] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const { settings: s, located } = useLocation()
  const now = useNow(60_000)
  const [picking, setPicking] = useState(false)
  const faith = p.faith !== 'none'
  const home = homeOf(p)
  const homeLocated = !!locatedHome(p)
  const times = faith ? prayerTimesFor(s, now) : null
  const typedCoords = typeof p.lat === 'number' || typeof p.lng === 'number'

  return (
    <Card title={t('Location')} icon={<Navigation size={16} className="text-violet-500" />}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">
              <PlaceText place={home} empty={t('Not set')} />
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {faith ? t('Weather, rain alerts and prayer times use it, on all your devices.') : t('Weather and rain alerts use it, on all your devices.')}
            </p>
            {!homeLocated && located && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {s.place ? t('Until you set it, this device uses {place}.', { place: s.place }) : t('Until you set it, this device uses its own location.')}
              </p>
            )}
            {home && !homeLocated && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">{t('Search for your city to get the weather there.')}</p>}
          </div>
          <Button size="sm" variant={home ? 'subtle' : 'primary'} onClick={() => setPicking(true)}>
            <MapPin size={14} /> {home ? t('Change') : t('Set location')}
          </Button>
        </div>

        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-medium text-slate-500 dark:text-slate-400">{t('Coordinates')}</summary>
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={t('Latitude')}>
                <NumberInput value={p.lat} onChange={(lat) => void setP({ lat, lng: p.lng ?? s.lng, city: p.city || s.place || t('My location') })} placeholder={t('e.g. {example}', { example: '12.3456' })} />
              </Field>
              <Field label={t('Longitude')}>
                <NumberInput value={p.lng} onChange={(lng) => void setP({ lng, lat: p.lat ?? s.lat, city: p.city || s.place || t('My location') })} placeholder={t('e.g. {example}', { example: '−45.6789' })} />
              </Field>
            </div>
            {typedCoords && !hasLocation({ ...DEFAULT_PRAYER, lat: p.lat, lng: p.lng }) && (
              <p className="text-sm text-rose-600 dark:text-rose-400">{t('Check the location: latitude is −90 to 90 and longitude −180 to 180.')}</p>
            )}
            <Field label={t('Place name (shown on the hub)')}>
              <TextInput value={p.city} onSave={(city) => void setP({ city })} placeholder={t('e.g. Home')} />
            </Field>
          </div>
        </details>

        {faith && (
          <>
            <Field label={t('Calculation method (this device)')}>
              <select className="field" value={s.method} onChange={(e) => void setDevice({ method: e.target.value as MethodKey })}>
                {METHODS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {t(m.label)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('Asr time')}>
              <Segmented
                value={s.madhab}
                onChange={(madhab) => void setDevice({ madhab })}
                options={[
                  { value: 'shafi', label: t('Standard') },
                  { value: 'hanafi', label: t('Hanafi') },
                ]}
              />
            </Field>
            {times ? (
              <div className="grid grid-cols-3 gap-1.5 text-center text-xs sm:grid-cols-6">
                {times.map((x) => (
                  <div key={x.key} className="rounded-lg bg-slate-50 py-1.5 dark:bg-slate-800/60">
                    <div className="text-slate-500 dark:text-slate-400">{x.name}</div>
                    <div className="font-semibold tabular-nums">{formatClock(x.time)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">{t('Set a location to see today’s prayer times.')}</p>
            )}
          </>
        )}
      </div>

      <Sheet open={picking} onClose={() => setPicking(false)} title={t('Location')}>
        <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
          {faith ? t('It’s the same on all your devices, for weather, rain alerts and prayer times.') : t('It’s the same on all your devices, for weather and rain alerts.')}
        </p>
        <PlacePicker
          autoFocus
          current={locatedHome(p)}
          onPick={async (place) => {
            await setHome(place)
            setPicking(false)
            toast(t('Location set to {place}.', { place: place.name }), { tone: 'success' })
          }}
          onManual={async (city, country) => {
            await setHomeByName(city, country)
            setPicking(false)
            toast(t('Location set to {place}.', { place: city.trim() }), { tone: 'success' })
          }}
        />
      </Sheet>
    </Card>
  )
}

function NumberInput({ value, onChange, placeholder }: { value?: number; onChange: (v: number | undefined) => void; placeholder?: string }) {
  const [text, setText] = useState<string | null>(null)
  return (
    <input
      className="field"
      inputMode="decimal"
      value={text ?? value?.toString() ?? ''}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text === null) return
        const n = typedCoordinate(text)
        if (n !== null) onChange(n)
        setText(null)
      }}
    />
  )
}

/** Keeps typing local and saves when you leave the box. */
function TextInput({ value, onSave, placeholder }: { value: string; onSave: (v: string) => void; placeholder?: string }) {
  const [text, setText] = useState<string | null>(null)
  return (
    <input
      className="field"
      value={text ?? value}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text !== null && text !== value) onSave(text.trim())
        setText(null)
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}
