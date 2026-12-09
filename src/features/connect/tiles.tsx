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
import { cx } from '../../components/ui'
import { formatNumber, t } from '../../i18n'
import { usePref } from '../../lib/prefs'
import { useProfile } from '../../lib/profile'
import { describe, kindOf, useWeather, type WeatherKind } from '../../lib/weather'
import { externalLink } from '../../platform'
import { SERVICE_NAME, detectMusicService, type MusicService } from './music'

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
  const vars = { weather: describe(w.code), high: w.high, low: w.low, rain: w.rain }
  const summary = w.rain >= 20 ? t('{weather}, high {high}°, low {low}°, {rain}% rain', vars) : t('{weather}, high {high}°, low {low}°', vars)
  return (
    <span
      className="inline-flex items-center gap-1 text-[13px] font-semibold text-slate-500 tabular-nums dark:text-slate-400"
      title={place ? t('{place}: {weather}', { place, weather: summary }) : summary}
    >
      <Icon size={15} strokeWidth={2.25} /> {formatNumber(w.temp)}°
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

/** Button colours per app: YouTube red, Spotify green, Apple Music pink. */
const SERVICE_TONE: Record<MusicService, string> = {
  youtube: 'bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20',
  spotify: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20',
  apple: 'bg-pink-50 text-pink-700 hover:bg-pink-100 dark:bg-pink-500/10 dark:text-pink-300 dark:hover:bg-pink-500/20',
}

/**
 * Playlist buttons under the hub grid. No music app lets a web app play, so each opens
 * its playlist in the app it belongs to. Hidden until you add some, or when the
 * music app is set to none.
 */
export function MusicStrip() {
  const [music] = usePref<MusicPrefs>('music', DEFAULT_MUSIC)
  const [profile] = useProfile()
  if (music.playlists.length === 0 || profile.music === 'none') return null
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:px-0" aria-label={t('Music')}>
      {music.playlists.map((p) => {
        const service = detectMusicService(p.url) ?? (profile.music === 'none' ? 'youtube' : profile.music)
        return (
          <a
            key={p.id}
            {...externalLink(p.url)}
            title={t('Open in {provider}', { provider: SERVICE_NAME[service] })}
            aria-label={t('{name}, opens in {provider}', { name: p.name, provider: SERVICE_NAME[service] })}
            className={cx('flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium transition active:scale-[0.98]', SERVICE_TONE[service])}
          >
            <Play size={13} className="shrink-0" fill="currentColor" />
            {p.name}
          </a>
        )
      })}
    </div>
  )
}
