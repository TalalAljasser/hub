import { useEffect } from 'react'
import { db, getSetting } from '../../db'
import { t } from '../../i18n'
import { useNow, useSetting } from '../../lib/hooks'
import { hasLocation } from '../../lib/prayer'
import { getLocation, useLocation } from '../profile/useLocation'
import type { RainHour } from './rain'

/**
 * Hourly rain for where you are, from Open-Meteo (free, no account), for your location
 * (Settings → You → Location, the same place the weather uses). Rounded to about 1 km
 * before it's sent, and kept on the device so the last forecast still shows offline.
 */

export interface RainForecast {
  lat: number
  lng: number
  /** IANA time zone of the place */
  timezone: string
  hours: RainHour[]
  fetchedAt: number
}

export const RAIN_KEY = 'rain-forecast'
const STALE = 60 * 60_000
const EMPTY: RainForecast = { lat: 0, lng: 0, timezone: '', hours: [], fetchedAt: 0 }

export async function fetchRainForecast(lat: number, lng: number): Promise<RainForecast> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}` +
    '&hourly=precipitation_probability,precipitation,weather_code&timezone=auto&forecast_days=3'
  const res = await fetch(url)
  if (!res.ok) throw new Error(t('Forecast unavailable ({status})', { status: res.status }))
  const d = (await res.json()) as {
    timezone?: string
    hourly?: { time?: string[]; precipitation_probability?: (number | null)[]; precipitation?: (number | null)[]; weather_code?: (number | null)[] }
  }
  const h = d.hourly
  if (!h?.time?.length) throw new Error(t('The forecast came back empty.'))
  const f: RainForecast = {
    lat,
    lng,
    timezone: d.timezone ?? '',
    hours: h.time.map((time, i) => ({
      time,
      prob: h.precipitation_probability?.[i] ?? 0,
      mm: h.precipitation?.[i] ?? 0,
      code: h.weather_code?.[i] ?? 0,
    })),
    fetchedAt: Date.now(),
  }
  await db.kv.put({ key: RAIN_KEY, value: f })
  return f
}

const near = (f: RainForecast, lat: number, lng: number) => Math.abs(f.lat - lat) <= 0.05 && Math.abs(f.lng - lng) <= 0.05

/**
 * The forecast for the saved place: the kept copy while it's fresh, otherwise a new one
 * (when online). Falls back to an older copy if fetching fails; null with no place set.
 */
export async function loadRainForecast(): Promise<RainForecast | null> {
  const at = await getLocation()
  if (!hasLocation(at)) return null
  const cached = await getSetting<RainForecast>(RAIN_KEY, EMPTY)
  const usable = cached.fetchedAt > 0 && near(cached, at.lat, at.lng)
  if (usable && Date.now() - cached.fetchedAt < STALE) return cached
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return usable ? cached : null
  try {
    return await fetchRainForecast(at.lat, at.lng)
  } catch (e) {
    console.warn('Rain forecast:', e)
    return usable ? cached : null
  }
}

/** The kept forecast straight away, refreshed when it's an hour old or you've moved. */
export function useRainForecast(): { forecast: RainForecast | null; located: boolean } {
  const { settings: at, located } = useLocation()
  const [cached, , loaded] = useSetting<RainForecast>(RAIN_KEY, EMPTY)
  const lat = at.lat
  const lng = at.lng
  const moved = located && cached.fetchedAt > 0 && !near(cached, lat!, lng!)
  const fetchedAt = cached.fetchedAt
  // Checked again while the app stays open, so tomorrow doesn't show yesterday's forecast.
  const now = useNow(10 * 60_000).getTime()

  useEffect(() => {
    if (!loaded || !located || !navigator.onLine) return
    if (moved || now - fetchedAt > STALE) fetchRainForecast(lat!, lng!).catch((e) => console.warn('Rain forecast:', e))
  }, [loaded, located, fetchedAt, moved, lat, lng, now])

  return { forecast: located && cached.fetchedAt > 0 && !moved ? cached : null, located }
}
