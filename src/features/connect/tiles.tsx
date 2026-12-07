import { format } from 'date-fns'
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
  Music,
  Play,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import { Tile } from '../../components/Tile'
import { fromKey } from '../../lib/dates'
import { usePref } from '../../lib/prefs'
import { describe, kindOf, useWeather, type WeatherKind } from '../../lib/weather'
import type { TileProps } from '../types'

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

export function WeatherTile({ go, className }: TileProps) {
  const { weather: w, located, place } = useWeather()
  if (!located) {
    return (
      <Tile label="Weather" icon={<Sun size={14} />} tone="bg-sky-400" onOpen={() => go('settings')} className={className}>
        <p className="text-sm text-slate-500 dark:text-slate-400">Set your location under Prayer times to see the weather.</p>
      </Tile>
    )
  }
  if (!w) {
    return (
      <Tile label="Weather" icon={<Sun size={14} />} tone="bg-sky-400" onOpen={() => go('settings')} className={className}>
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading the forecast…</p>
      </Tile>
    )
  }
  const Icon = weatherIcon(w.code, w.isDay)
  return (
    <Tile label={place || 'Weather'} icon={<Icon size={14} />} tone="bg-sky-400" onOpen={() => go('settings')} className={className}>
      <div className="flex items-center gap-2">
        <Icon size={30} className="shrink-0 text-sky-500" strokeWidth={1.75} />
        <p className="text-3xl leading-none font-bold tabular-nums">{w.temp}°</p>
      </div>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{describe(w.code)}</p>
      <p className="mt-auto pt-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
        H {w.high}° · L {w.low}°{w.rain >= 20 ? ` · ${w.rain}% rain` : ''}
      </p>
      <div className="mt-2 hidden gap-3 text-[11px] text-slate-400 tabular-nums md:flex dark:text-slate-500">
        {w.days.slice(1, 4).map((d) => {
          const DayIcon = weatherIcon(d.code)
          return (
            <span key={d.date} className="flex items-center gap-1" title={describe(d.code)}>
              {format(fromKey(d.date), 'EEE')} <DayIcon size={12} /> {d.high}°
            </span>
          )
        })}
      </div>
    </Tile>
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

/** Playlist buttons: YouTube Music has no API, so each one opens the playlist in the app. */
export function MusicTile({ go, className }: TileProps) {
  const [music] = usePref<MusicPrefs>('music', DEFAULT_MUSIC)
  const lists = music.playlists.slice(0, 4)
  return (
    <Tile label="Music" icon={<Music size={14} />} tone="bg-red-500" onOpen={() => go('settings', { focus: 'music' })} className={className}>
      {lists.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Add your YouTube Music playlists (study, gym, focus) in Settings for one-tap play.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {lists.map((p) => (
            <a
              key={p.id}
              href={p.url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="flex min-w-0 items-center gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700 transition hover:bg-red-100 active:scale-[0.98] dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20"
            >
              <Play size={14} className="shrink-0" fill="currentColor" />
              <span className="truncate">{p.name}</span>
            </a>
          ))}
        </div>
      )}
    </Tile>
  )
}
