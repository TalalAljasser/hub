import { useEffect } from 'react'
import { db } from '../db'
import { t } from '../i18n'
import { useLocation } from '../features/profile/useLocation'
import { useNow, useOnline, useSetting } from './hooks'

/**
 * Weather from Open-Meteo (free, no account), for your location (Settings → You →
 * Location; see features/profile/useLocation.ts). The location is rounded to about 1 km
 * before it's sent. Kept on the device so the tile still shows the last forecast offline.
 */

export interface Weather {
  temp: number
  code: number
  isDay: boolean
  high: number
  low: number
  rain: number
  lat: number
  lng: number
  fetchedAt: number
  days: { date: string; high: number; low: number; code: number; rain: number }[]
}

const KEY = 'weather'
const STALE = 30 * 60_000
const EMPTY = { fetchedAt: 0 } as Weather

export async function fetchWeather(lat: number, lng: number): Promise<Weather> {
  const la = lat.toFixed(2)
  const lo = lng.toFixed(2)
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}` +
    '&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max' +
    '&timezone=auto&forecast_days=4'
  const res = await fetch(url)
  if (!res.ok) throw new Error(t('Weather unavailable ({status})', { status: res.status }))
  const d = (await res.json()) as {
    current: { temperature_2m: number; weather_code: number; is_day: number }
    daily: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; weather_code: number[]; precipitation_probability_max: (number | null)[] }
  }
  const w: Weather = {
    temp: Math.round(d.current.temperature_2m),
    code: d.current.weather_code,
    isDay: d.current.is_day === 1,
    high: Math.round(d.daily.temperature_2m_max[0]),
    low: Math.round(d.daily.temperature_2m_min[0]),
    rain: d.daily.precipitation_probability_max[0] ?? 0,
    lat,
    lng,
    fetchedAt: Date.now(),
    days: d.daily.time.map((date, i) => ({
      date,
      high: Math.round(d.daily.temperature_2m_max[i]),
      low: Math.round(d.daily.temperature_2m_min[i]),
      code: d.daily.weather_code[i],
      rain: d.daily.precipitation_probability_max[i] ?? 0,
    })),
  }
  await db.kv.put({ key: KEY, value: w })
  return w
}

/** WMO weather code → words, in the app's language. */
export function describe(code: number): string {
  if (code === 0) return t('Clear')
  if (code <= 2) return t('Partly cloudy')
  if (code === 3) return t('Cloudy')
  if (code <= 48) return t('Fog')
  if (code <= 57) return t('Drizzle')
  if (code <= 67) return t('Rain')
  if (code <= 77) return t('Snow')
  if (code <= 82) return t('Showers')
  if (code <= 86) return t('Snow showers')
  return t('Thunderstorm')
}

export type WeatherKind = 'clear' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm'

export function kindOf(code: number): WeatherKind {
  if (code === 0) return 'clear'
  if (code <= 2) return 'partly'
  if (code === 3) return 'cloud'
  if (code <= 48) return 'fog'
  if (code <= 57) return 'drizzle'
  if (code <= 67 || (code >= 80 && code <= 82)) return 'rain'
  if (code <= 86) return 'snow'
  return 'storm'
}

/** The latest weather for your location: cached straight away, refreshed when stale. */
export function useWeather(): { weather: Weather | null; located: boolean; place?: string } {
  const { settings: at, located } = useLocation()
  const [cached, , loaded] = useSetting<Weather>(KEY, EMPTY)
  const lat = at.lat
  const lng = at.lng
  const moved = located && cached.fetchedAt > 0 && (Math.abs(cached.lat - lat!) > 0.05 || Math.abs(cached.lng - lng!) > 0.05)
  // Both checked again while the app stays open, so a failed fetch is retried.
  const now = useNow(10 * 60_000).getTime()
  const online = useOnline()
  const stale = now - cached.fetchedAt > STALE

  useEffect(() => {
    if (!loaded || !located || !online) return
    if (stale || moved) fetchWeather(lat!, lng!).catch((e) => console.warn('Weather:', e))
  }, [loaded, located, online, stale, moved, lat, lng, now])

  return { weather: located && cached.fetchedAt > 0 && !moved ? cached : null, located, place: at.place }
}
