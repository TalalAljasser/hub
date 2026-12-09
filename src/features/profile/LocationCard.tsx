import { Home, MapPin, Navigation } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, Field, Segmented, Sheet } from '../../components/ui'
import { toast } from '../../components/Toast'
import { formatClock } from '../../lib/dates'
import { useNow, useSetting } from '../../lib/hooks'
import { DEFAULT_PRAYER, METHODS, hasLocation, prayerTimesFor, type MethodKey, type PrayerSettings } from '../../lib/prayer'
import { useProfile } from '../../lib/profile'
import { platform } from '../../platform'
import { locatedHome } from './actions'
import { setDeviceLocation } from './location'
import { PlacePicker } from './PlacePicker'
import { distanceKm } from './places'

/**
 * This device's location (weather, and prayer times when Faith is on). Per device, so
 * a laptop left at home and a phone abroad can differ; it starts from your home city.
 */
export function LocationCard() {
  const [s, setS] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const [p] = useProfile()
  const now = useNow(60_000)
  const [picking, setPicking] = useState(false)
  const faith = p.faith !== 'none'
  const home = locatedHome(p)
  const located = hasLocation(s)
  const atHome = !!home && located && distanceKm(home, s) < 1
  const times = faith ? prayerTimesFor(s, now) : null

  return (
    <Card title={faith ? 'Location and prayer times' : 'Location'} icon={<Navigation size={16} className="text-violet-500" />}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">{located ? s.place || 'My location' : 'Not set'}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {faith ? 'Weather and prayer times on this device.' : 'Weather on this device.'} Worked out here, so it works offline.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {home && !atHome && (
              <Button
                size="sm"
                onClick={async () => {
                  platform.haptic()
                  await setDeviceLocation(home, p.country)
                  toast(`This device now uses ${home.name}.`, { tone: 'success' })
                }}
              >
                <Home size={14} /> Use {home.name}
              </Button>
            )}
            <Button size="sm" variant={located ? 'subtle' : 'primary'} onClick={() => setPicking(true)}>
              <MapPin size={14} /> {located ? 'Change' : 'Set location'}
            </Button>
          </div>
        </div>

        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-medium text-slate-500 dark:text-slate-400">Coordinates</summary>
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Latitude">
                <NumberInput value={s.lat} onChange={(lat) => setS({ lat })} placeholder="e.g. 51.5072" />
              </Field>
              <Field label="Longitude">
                <NumberInput value={s.lng} onChange={(lng) => setS({ lng })} placeholder="e.g. −0.1276" />
              </Field>
            </div>
            {typeof s.lat === 'number' && typeof s.lng === 'number' && !located && (
              <p className="text-sm text-rose-600 dark:text-rose-400">Check the location: latitude is −90 to 90 and longitude −180 to 180.</p>
            )}
            <Field label="Place name (shown on the hub)">
              <TextInput value={s.place ?? ''} onSave={(place) => setS({ place })} placeholder="e.g. Home" />
            </Field>
          </div>
        </details>

        {faith && (
          <>
            <Field label="Calculation method">
              <select className="field" value={s.method} onChange={(e) => setS({ method: e.target.value as MethodKey })}>
                {METHODS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Asr time">
              <Segmented
                value={s.madhab}
                onChange={(madhab) => setS({ madhab })}
                options={[
                  { value: 'shafi', label: 'Standard' },
                  { value: 'hanafi', label: 'Hanafi' },
                ]}
              />
            </Field>
            {times ? (
              <div className="grid grid-cols-3 gap-1.5 text-center text-xs sm:grid-cols-6">
                {times.map((t) => (
                  <div key={t.key} className="rounded-lg bg-slate-50 py-1.5 dark:bg-slate-800/60">
                    <div className="text-slate-500 dark:text-slate-400">{t.name}</div>
                    <div className="font-semibold tabular-nums">{formatClock(t.time)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">Set a location to see today’s prayer times.</p>
            )}
          </>
        )}
      </div>

      <Sheet open={picking} onClose={() => setPicking(false)} title="This device’s location">
        <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">Only this device changes. To change where you live everywhere, use Where you live under You.</p>
        <PlacePicker
          autoFocus
          current={home}
          onPick={async (place) => {
            await setDeviceLocation(place, located ? p.country : undefined)
            setPicking(false)
            toast(`This device now uses ${place.name}.`, { tone: 'success' })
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
        const n = parseFloat(text.replace('−', '-'))
        onChange(Number.isFinite(n) ? n : undefined)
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
