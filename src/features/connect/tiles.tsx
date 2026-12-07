import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Moon,
  Play,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import { usePref } from '../../lib/prefs'
import { describe, kindOf, useWeather, type WeatherKind } from '../../lib/weather'

const ICONS: Record<WeatherKind, [LucideIcon, LucideIcon]> = {
  clear: [Sun, Moon],
  partly: [CloudSun, CloudMoon],
  cloud: [Cloud, Cloud],
  fog: [CloudFog, CloudFog],
  drizzle: [CloudDrizzle, CloudDrizzle],
  rain: [CloudRain, CloudRain],
  snow: [CloudSnow, CloudSnow],
  storm: [CloudLightning, CloudLightning],
}

export function weatherIcon(code: number, day = true): LucideIcon {
  return ICONS[kindOf(code)][day ? 0 : 1]
}

/** Today's weather in a few characters, for the hub's date line. Nothing until there's a forecast. */
export function WeatherChip() {
  const { weather: w, place } = useWeather()
  if (!w) return null
  const Icon = weatherIcon(w.code, w.isDay)
  return (
    <span
      className="inline-flex items-center gap-1 text-[13px] font-semibold text-slate-500 tabular-nums dark:text-slate-400"
      title={`${place ? `${place}: ` : ''}${describe(w.code)}, high ${w.high}°, low ${w.low}°${w.rain >= 20 ? `, ${w.rain}% rain` : ''}`}
    >
      <Icon size={15} strokeWidth={2.25} /> {w.temp}°
    </span>
  )
}

export interface Playlist {
  id: string
  name: string
  url: string
}

export interface MusicPrefs {
  playlists: Playlist[]
}

export const DEFAULT_MUSIC: MusicPrefs = { playlists: [] }

/** Playlist buttons under the hub grid (YouTube Music has no API, so each opens the playlist in the app). Hidden until you add some. */
export function MusicStrip() {
  const [music] = usePref<MusicPrefs>('music', DEFAULT_MUSIC)
  if (music.playlists.length === 0) return null
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" aria-label="Music">
      {music.playlists.map((p) => (
        <a
          key={p.id}
          href={p.url}
          target="_blank"
          rel="noreferrer"
          className="flex shrink-0 items-center gap-2 rounded-full bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 transition hover:bg-red-100 active:scale-[0.98] dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20"
        >
          <Play size={13} className="shrink-0" fill="currentColor" />
          {p.name}
        </a>
      ))}
    </div>
  )
}
