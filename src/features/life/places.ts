/**
 * Looking up a city for a trip (Open-Meteo's free geocoding, no account), mainly to fill
 * in its time zone. Fails with a message fit to show.
 */

import { t } from '../../i18n'

export interface Place {
  name: string
  country?: string
  region?: string
  timezone?: string
  /** "Paris, France" */
  label: string
}

interface RawPlace {
  name?: string
  country?: string
  admin1?: string
  timezone?: string
}

export function parsePlaces(raw: unknown): Place[] {
  const results = (raw as { results?: RawPlace[] } | null)?.results
  if (!Array.isArray(results)) return []
  const seen = new Set<string>()
  const out: Place[] = []
  for (const r of results) {
    if (!r?.name) continue
    const region = r.admin1 && r.admin1 !== r.name ? r.admin1 : undefined
    const label = [r.name, r.country].filter(Boolean).join(', ')
    const key = `${label}|${region ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ name: r.name, country: r.country, region, timezone: r.timezone, label })
  }
  return out
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=en&format=json`, { signal })
  if (!res.ok) throw new Error(t('Couldn’t look that up ({status}).', { status: String(res.status) }))
  return parsePlaces(await res.json())
}
