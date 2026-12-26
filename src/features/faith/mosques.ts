import { LANG, LOCALE, t, type Lang } from '../../i18n'

/**
 * Nearby mosques from OpenStreetMap through the Overpass API (free, no key, allows web
 * pages to read it). Several public servers are tried in turn, as any one can be busy.
 */

export interface Mosque {
  id: string
  name: string
  lat: number
  lng: number
  /** Metres from where you are */
  distance: number
  address?: string
}

export const OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

export const RADII = [2000, 5000, 10000] as const
export type Radius = (typeof RADII)[number]

export function overpassQuery(lat: number, lng: number, radius: number): string {
  const r = Math.round(Math.min(25000, Math.max(200, radius)))
  // Rounded to about 100 m: plenty to find nearby mosques, without sending exactly where you are.
  const at = `${lat.toFixed(3)},${lng.toFixed(3)}`
  return `[out:json][timeout:25];(nwr["amenity"="place_of_worship"]["religion"="muslim"](around:${r},${at}););out center tags 80;`
}

/** Metres between two points (haversine). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000
  const rad = (x: number) => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

interface Element {
  type?: string
  id?: number
  lat?: number
  lon?: number
  center?: { lat?: number; lon?: number }
  tags?: Record<string, string>
}

function addressOf(tags: Record<string, string>): string | undefined {
  const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ')
  const parts = [street, tags['addr:city'] || tags['addr:suburb'], tags['addr:postcode']].filter(Boolean)
  return parts.length ? parts.join(', ') : undefined
}

/**
 * Overpass JSON → mosques, nearest first. A building mapped twice (as a point and as
 * its outline) shows once. Throws when the answer isn't one (a busy server's error page).
 * Names come in the app's language when the map has one (name:ar in Arabic, name:en in English).
 */
export function parseOverpass(json: unknown, from: { lat: number; lng: number }, lang: Lang = LANG): Mosque[] {
  const els = (json as { elements?: unknown } | null)?.elements
  if (!Array.isArray(els)) throw new Error(t('Unexpected answer from the map server.'))
  const out: Mosque[] = []
  for (const e of els as Element[]) {
    const lat = e.lat ?? e.center?.lat
    const lng = e.lon ?? e.center?.lon
    if (typeof lat !== 'number' || typeof lng !== 'number') continue
    const tags = e.tags ?? {}
    const name = (lang === 'ar' ? tags['name:ar'] || tags.name || tags['name:en'] : tags['name:en'] || tags.name || tags['name:ar']) || tags.official_name || ''
    const m: Mosque = { id: `${e.type ?? 'n'}${e.id ?? out.length}`, name: name.trim() || t('Mosque'), lat, lng, distance: Math.round(distanceMeters(from, { lat, lng })) }
    const address = addressOf(tags)
    if (address) m.address = address
    const twin = out.find((o) => o.name === m.name && distanceMeters(o, m) < 80)
    if (twin) {
      if (!twin.address && m.address) twin.address = m.address
      continue
    }
    out.push(m)
  }
  // A query that gave up still answers 200, with nothing in it: not "no mosques here".
  const remark = (json as { remark?: unknown }).remark
  if (!out.length && typeof remark === 'string' && /runtime error/i.test(remark)) throw new Error(t('Unexpected answer from the map server.'))
  return out.sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name))
}

/** Miles where people use them. */
export function usesMiles(country: string): boolean {
  return ['GB', 'US', 'LR', 'MM'].includes(country.toUpperCase())
}

/** A length in the app's language: "1.2 km" (كم in Arabic), with exactly `digits` decimals. */
function unit(n: number, name: 'meter' | 'kilometer' | 'mile' | 'yard', digits = 0): string {
  return new Intl.NumberFormat(LOCALE, { style: 'unit', unit: name, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n)
}

/** "350 m", "1.2 km", "0.4 mi", "12 mi" */
export function formatDistance(meters: number, miles: boolean): string {
  if (miles) {
    const mi = meters / 1609.344
    if (mi < 0.1) return unit(Math.max(10, Math.round(meters * 1.09361 / 10) * 10), 'yard')
    return mi < 10 ? unit(mi, 'mile', 1) : unit(Math.round(mi), 'mile')
  }
  if (meters < 1000) return unit(Math.max(10, Math.round(meters / 10) * 10), 'meter')
  const km = meters / 1000
  return km < 10 ? unit(km, 'kilometer', 1) : unit(Math.round(km), 'kilometer')
}

/** "2 km" or "1 mi" for a search radius. */
export function radiusLabel(r: number, miles: boolean): string {
  const n = miles ? Math.round((r / 1609.344) * 2) / 2 : r / 1000
  return unit(n, miles ? 'mile' : 'kilometer', Number.isInteger(n) ? 0 : 1)
}

/** Apple Maps on Apple devices (opens the Maps app), Google Maps elsewhere. */
export function mapsUrl(m: Pick<Mosque, 'name' | 'lat' | 'lng'>, apple: boolean): string {
  const ll = `${m.lat.toFixed(6)},${m.lng.toFixed(6)}`
  return apple
    ? `https://maps.apple.com/?q=${encodeURIComponent(m.name)}&ll=${ll}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ll)}`
}

export function isApple(ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  return /iPhone|iPad|iPod|Macintosh/.test(ua)
}

/** Asks each server in turn; throws a message fit to show when none answers. */
export async function findMosques(lat: number, lng: number, radius: number, fetcher: typeof fetch = fetch): Promise<Mosque[]> {
  const body = new URLSearchParams({ data: overpassQuery(lat, lng, radius) })
  for (const url of OVERPASS_URLS) {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 20_000)
    try {
      const res = await fetcher(url, { method: 'POST', body, signal: ctrl.signal })
      if (!res.ok) continue
      return parseOverpass(await res.json(), { lat, lng })
    } catch {
      /* try the next server */
    } finally {
      clearTimeout(timer)
    }
  }
  throw new Error(t('The map servers are busy or out of reach. Try again in a minute.'))
}

/** The last search, kept on this device so the list shows offline. */
export interface MosqueCache {
  lat: number
  lng: number
  radius: number
  at: number
  items: Mosque[]
}

export const MOSQUES_KEY = 'mosques'

/** A saved search still fits if it was for (nearly) the same place and radius. */
export function cacheFits(c: MosqueCache | null | undefined, lat: number, lng: number, radius: number): c is MosqueCache {
  return !!c && c.radius === radius && distanceMeters(c, { lat, lng }) < 300
}
