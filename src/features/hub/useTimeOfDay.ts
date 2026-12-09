import { useEffect } from 'react'
import { useNow, useSetting } from '../../lib/hooks'
import { PALETTES, type PaletteId } from '../../lib/palette'
import { DEFAULT_PRAYER, prayerTimesFor, type PrayerSettings } from '../../lib/prayer'
import { useProfile } from '../../lib/profile'
import { hexHue, sunTimes, todState } from './timeOfDay'

/** Per-device feel settings (haptics and celebrations live in localStorage, read without waiting). */
export interface FeelSettings {
  /** Colours through the day */
  timeOfDay: boolean
}

export const DEFAULT_FEEL: FeelSettings = { timeOfDay: false }

export function useFeel() {
  return useSetting<FeelSettings>('hub-feel', DEFAULT_FEEL)
}

/**
 * Turns "Colours through the day" on <html>: data-tod (dawn, day, sunset, night),
 * --tod-shift for the accent and --tod-wash for the hub. Updates every minute; when
 * it's off everything goes back to the palette's own colours.
 */
export function useTimeOfDayTheme(palette: PaletteId): void {
  const [feel] = useFeel()
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const [profile] = useProfile()
  const now = useNow(60_000)
  const minute = Math.floor(now.getTime() / 60_000)
  const faith = profile.faith === 'islam'
  const { lat, lng, method, madhab } = prayer

  useEffect(() => {
    const root = document.documentElement
    if (!feel.timeOfDay) {
      delete root.dataset.tod
      root.style.removeProperty('--tod-shift')
      root.style.removeProperty('--tod-wash')
      return
    }
    const at = new Date(minute * 60_000)
    let times
    try {
      times = sunTimes(at, prayerTimesFor({ lat, lng, method, madhab }, at), faith)
    } catch {
      times = sunTimes(at, null, faith)
    }
    const accent = (PALETTES.find((p) => p.id === palette) ?? PALETTES[0]).light[2]
    const s = todState(at, times, hexHue(accent))
    root.dataset.tod = s.period
    root.style.setProperty('--tod-shift', s.shift.toFixed(2))
    root.style.setProperty('--tod-wash', `rgb(${s.wash.r} ${s.wash.g} ${s.wash.b} / ${s.wash.a})`)
  }, [feel.timeOfDay, lat, lng, method, madhab, faith, palette, minute])
}
