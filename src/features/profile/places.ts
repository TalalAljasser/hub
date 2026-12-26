import { LANG, t } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { countryName } from './countries'

/**
 * Finding a city: Open-Meteo's free place search (the same service as the weather, no
 * account, nothing personal sent: just what you type). Works for anyone, with or
 * without the Hub server.
 */

export interface Place {
  /** City or town, e.g. "Leeds" */
  name: string
  /** State, county or province, e.g. "England" */
  region?: string
  /** ISO country code, e.g. "GB"; '' when unknown */
  country: string
  lat: number
  lng: number
  /** IANA time zone, e.g. "Europe/London" */
  timezone?: string
}

/** "Leeds, England, United Kingdom" (the region is left out when it repeats the name). */
export function placeLabel(p: Pick<Place, 'name' | 'region' | 'country'>): string {
  const parts = [p.name, p.region && p.region !== p.name ? p.region : '', p.country ? countryName(p.country) : '']
  return parts.filter(Boolean).join(LANG === 'ar' ? '، ' : ', ')
}

/** Open-Meteo's search answer → places (anything malformed is skipped). */
export function parseGeocode(json: unknown): Place[] {
  const results = (json as { results?: unknown })?.results
  if (!Array.isArray(results)) return []
  const out: Place[] = []
  for (const r of results as Record<string, unknown>[]) {
    const lat = Number(r.latitude)
    const lng = Number(r.longitude)
    if (typeof r.name !== 'string' || !Number.isFinite(lat) || !Number.isFinite(lng)) continue
    out.push({
      name: r.name,
      region: typeof r.admin1 === 'string' ? r.admin1 : undefined,
      country: typeof r.country_code === 'string' ? r.country_code.toUpperCase() : '',
      lat: Math.round(lat * 1e4) / 1e4,
      lng: Math.round(lng * 1e4) / 1e4,
      timezone: typeof r.timezone === 'string' ? r.timezone : undefined,
    })
  }
  return out
}

/** The city a time zone is named after: "Europe/London" → "London", "America/Argentina/Buenos_Aires" → "Buenos Aires". */
export function cityFromTimeZone(tz: string): string {
  const parts = tz.split('/')
  if (parts.length < 2 || /^(Etc|SystemV)$/.test(parts[0])) return ''
  return parts[parts.length - 1].replace(/_/g, ' ')
}

/** Of the places found for a time zone's city, the one in that time zone (first if none). */
export function pickForTimeZone(places: Place[], tz: string): Place | undefined {
  return places.find((p) => p.timezone === tz) ?? places[0]
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** The closest place within `maxKm` of a point. */
export function nearestPlace(places: Place[], at: { lat: number; lng: number }, maxKm = 75): Place | undefined {
  let best: Place | undefined
  let bestKm = maxKm
  for (const p of places) {
    const km = distanceKm(p, at)
    if (km <= bestKm) {
      best = p
      bestKm = km
    }
  }
  return best
}

/**
 * A place for an exact position: named after a known place within reach (the one you
 * picked, or the time-zone guess), otherwise "My location" in the guessed country.
 */
export function placeAt(pos: { lat: number; lng: number }, known: (Place | null | undefined)[]): Place {
  const list = known.filter((p): p is Place => !!p)
  const near = nearestPlace(list, pos)
  return {
    name: near?.name ?? t('My location'),
    region: near?.region,
    country: near?.country ?? list[0]?.country ?? '',
    lat: pos.lat,
    lng: pos.lng,
    timezone: near?.timezone ?? list[0]?.timezone,
  }
}

/**
 * The place for an exact position. The chosen one (and its country and time zone) only
 * counts while you're still within reach of it; from further away they're guessed afresh.
 */
export async function placeHere(pos: { lat: number; lng: number }, current: Place | null | undefined, found: Place[], tz?: string): Promise<Place> {
  if (current && nearestPlace([current], pos)) return placeAt(pos, [current, ...found])
  const guess = await guessFromTimeZone(tz)
  // With no guess (offline), a search result far away says nothing about where you are.
  return placeAt(pos, guess ? [guess, ...found] : [nearestPlace(found, pos)])
}

/**
 * A latitude or longitude as typed ("24.7", "24,7", "٢٤٫٧"): undefined when the box was
 * emptied, null when it can't be read (keep what was there).
 */
export function typedCoordinate(text: string): number | null | undefined {
  const s = normalizeDigits(text)
    // Invisible direction marks some Arabic keyboards add, and a degree sign.
    .replace(/[\u200e\u200f\u061c°]/g, '')
    .replace('−', '-')
    .replace(/[,،]/, '.')
    .trim()
  if (!s) return undefined
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** Place names in the app's language when it's Arabic, otherwise the device's. */
function language(): string {
  if (LANG === 'ar') return 'ar'
  const lang = typeof navigator !== 'undefined' ? navigator.language : 'en'
  return (lang || 'en').slice(0, 2).toLowerCase()
}

/** Places matching what was typed. Throws an Error with a message fit to show. */
export async function searchPlaces(query: string, count = 8): Promise<Place[]> {
  const q = query.trim()
  if (q.length < 2) return []
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new Error(t('You’re offline. Choose your country below and type your city instead.'))
  let res: Response
  try {
    res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=${count}&language=${language()}&format=json`)
  } catch {
    throw new Error(t('Couldn’t search right now. Check your connection, or type your city below.'))
  }
  if (!res.ok) throw new Error(t('The place search isn’t working right now. Type your city below instead.'))
  return parseGeocode(await res.json())
}

/** A first guess from the device's time zone (no permission needed); null if there's nothing to go on. */
export async function guessFromTimeZone(tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''): Promise<Place | null> {
  const city = cityFromTimeZone(tz)
  if (!city) return null
  try {
    return pickForTimeZone(await searchPlaces(city, 5), tz) ?? null
  } catch {
    return null
  }
}

/** This device's position (asks for permission). Throws an Error with a message fit to show. */
export function currentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error(t('Location isn’t available here. Search for your city instead.')))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: Math.round(pos.coords.latitude * 1e4) / 1e4, lng: Math.round(pos.coords.longitude * 1e4) / 1e4 }),
      (e) => reject(new Error(e.code === 1 ? t('Location permission was turned down. Search for your city instead.') : t('Couldn’t find your location. Search for your city instead.'))),
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 10 * 60_000 },
    )
  })
}
