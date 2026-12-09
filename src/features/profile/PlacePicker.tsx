import { Loader2, LocateFixed, MapPin, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button, cx } from '../../components/ui'
import { LANG, t } from '../../i18n'
import { platform } from '../../platform'
import { countryName, countryOptions } from './countries'
import { currentPosition, guessFromTimeZone, placeAt, placeLabel, searchPlaces, type Place } from './places'

/**
 * Choose a city: search by name, use this device's exact location, or (offline, or
 * if it can't be found) type the city and pick the country.
 */
export function PlacePicker({
  current,
  onPick,
  onManual,
  autoFocus,
}: {
  /** What's chosen now, so an exact location can keep its name. */
  current?: Place | null
  onPick: (p: Place) => void | Promise<void>
  /** Typed by hand: no coordinates. Leave out to hide that option. */
  onManual?: (city: string, country: string) => void | Promise<void>
  autoFocus?: boolean
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Place[]>([])
  const [searching, setSearching] = useState(false)
  const [gps, setGps] = useState(false)
  const [error, setError] = useState('')
  const [city, setCity] = useState('')
  const [country, setCountry] = useState(current?.country ?? '')
  const countries = useMemo(() => countryOptions(), [])

  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) return
    let live = true
    const timer = setTimeout(() => {
      setSearching(true)
      searchPlaces(q)
        .then((r) => {
          if (!live) return
          setResults(r)
          setError(r.length ? '' : t('Nothing found. Check the spelling, or type it below.'))
        })
        .catch((e: unknown) => live && setError(e instanceof Error ? e.message : t('Couldn’t search right now.')))
        .finally(() => live && setSearching(false))
    }, 300)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query])

  async function pick(p: Place) {
    platform.haptic()
    setError('')
    await onPick(p)
    setQuery('')
    setResults([])
  }

  async function exact() {
    platform.haptic()
    setGps(true)
    setError('')
    try {
      const pos = await currentPosition()
      const guess = current ? null : await guessFromTimeZone()
      await onPick(placeAt(pos, [current, guess, ...results]))
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t find your location.'))
    } finally {
      setGps(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          className="field ps-9"
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoFocus={autoFocus}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            if (e.target.value.trim().length < 2) {
              setResults([])
              setError('')
            }
          }}
          placeholder={t('Search for your city')}
          aria-label={t('Search for your city')}
        />
        {searching && <Loader2 size={16} className="absolute end-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400" />}
      </div>

      {results.length > 0 && (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900" aria-label={t('Places found')}>
          {results.map((p) => (
            <li key={`${p.name}-${p.lat}-${p.lng}`}>
              <button type="button" onClick={() => void pick(p)} className="flex w-full items-center gap-3 px-3 py-2.5 text-start transition hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/60">
                <MapPin size={16} className="shrink-0 text-accent-500" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{[p.region !== p.name && p.region, countryName(p.country)].filter(Boolean).join(LANG === 'ar' ? '، ' : ', ')}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Button size="sm" onClick={() => void exact()} disabled={gps}>
        {gps ? <Loader2 size={14} className="animate-spin" /> : <LocateFixed size={14} />} {gps ? t('Finding you…') : t('Use my exact location')}
      </Button>

      {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      {onManual && (
        <details className="group text-sm">
          <summary className="cursor-pointer text-xs font-medium text-slate-500 dark:text-slate-400">{t('Can’t find it, or offline? Type it instead')}</summary>
          <form
            className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault()
              if (!city.trim()) return
              platform.haptic()
              void onManual(city, country)
              setCity('')
            }}
          >
            <input className="field" value={city} onChange={(e) => setCity(e.target.value)} placeholder={t('City or town')} aria-label={t('City or town')} />
            <select className={cx('field', !country && 'text-slate-400')} value={country} onChange={(e) => setCountry(e.target.value)} aria-label={t('Country')}>
              <option value="">{t('Country')}</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
            <Button type="submit" variant="primary" disabled={!city.trim()}>
              {t('Save')}
            </Button>
          </form>
          <p className="mt-1.5 text-xs text-slate-400">{t('Without a search, prayer times and weather need your exact location or coordinates.')}</p>
        </details>
      )}
    </div>
  )
}

/** "Leeds, England, United Kingdom", or a gentle "Not set yet". */
export function PlaceText({ place, empty }: { place: Pick<Place, 'name' | 'region' | 'country'> | null; empty?: string }) {
  return <>{place && place.name ? placeLabel(place) : (empty ?? t('Not set yet'))}</>
}
