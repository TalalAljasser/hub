/**
 * Colours through the day: the accent leans a little warmer at dawn and sunset and
 * cooler at night, and the hub gets a soft wash of the sky's colour. Boundaries come
 * from prayer times when faith features are on, else from sunrise and sunset.
 */

export type DayPeriod = 'dawn' | 'day' | 'sunset' | 'night'

export interface SunTimes {
  /** First light (Fajr, or an hour before sunrise) */
  dawn: Date
  sunrise: Date
  /** Sunset (Maghrib) */
  sunset: Date
  /** Dark (Isha, or 75 minutes after sunset) */
  dusk: Date
}

const MIN = 60_000

function at(day: Date, h: number, m: number): Date {
  const d = new Date(day)
  d.setHours(h, m, 0, 0)
  return d
}

const valid = (d: Date | undefined): d is Date => !!d && !Number.isNaN(d.getTime())

/**
 * The day's boundaries. `prayers` are that day's times (from lib/prayer), or null when
 * there's no location, in which case sensible fixed times are used.
 */
export function sunTimes(day: Date, prayers: { key: string; time: Date }[] | null, faith: boolean): SunTimes {
  const find = (k: string) => prayers?.find((p) => p.key === k)?.time
  const sunrise = valid(find('sunrise')) ? find('sunrise')! : at(day, 6, 30)
  const sunset = valid(find('maghrib')) ? find('maghrib')! : at(day, 18, 0)
  const fajr = find('fajr')
  const isha = find('isha')
  return {
    dawn: faith && valid(fajr) ? fajr : new Date(sunrise.getTime() - 60 * MIN),
    sunrise,
    sunset,
    dusk: faith && valid(isha) && isha > sunset ? isha : new Date(sunset.getTime() + 75 * MIN),
  }
}

export function periodAt(now: Date, t: SunTimes): DayPeriod {
  const x = now.getTime()
  if (x >= t.dawn.getTime() && x < t.sunrise.getTime() + 90 * MIN) return 'dawn'
  if (x >= t.sunrise.getTime() + 90 * MIN && x < t.sunset.getTime() - 90 * MIN) return 'day'
  if (x >= t.sunset.getTime() - 90 * MIN && x < t.dusk.getTime()) return 'sunset'
  return 'night'
}

/** The hue (OKLCH degrees) of a #rrggbb colour. */
export function hexHue(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return 0
  const n = parseInt(m[1], 16)
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const r = lin((n >> 16) & 255)
  const g = lin((n >> 8) & 255)
  const b = lin(n & 255)
  const l = Math.cbrt(0.4122214708 * r + 0.5363329343 * g + 0.0514459929 * b)
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const A = 1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s
  const h = (Math.atan2(B, A) * 180) / Math.PI
  return (h + 360) % 360
}

/** Signed degrees from `from` to `to` the short way round (-180..180). */
export function hueDelta(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180
}

interface Look {
  /** Target hue the accent leans towards, and how far (0..1) */
  hue: number
  lean: number
  /** Max degrees it may move */
  cap: number
  /** The hub's wash: r, g, b, alpha */
  wash: [number, number, number, number]
}

const LOOKS: Record<DayPeriod, Look> = {
  dawn: { hue: 25, lean: 0.35, cap: 30, wash: [255, 168, 128, 0.22] },
  day: { hue: 0, lean: 0, cap: 0, wash: [125, 185, 255, 0.08] },
  sunset: { hue: 50, lean: 0.4, cap: 40, wash: [255, 122, 72, 0.24] },
  night: { hue: 280, lean: 0.3, cap: 35, wash: [96, 96, 222, 0.2] },
}

function shiftFor(look: Look, accentHue: number): number {
  const d = hueDelta(accentHue, look.hue) * look.lean
  return Math.max(-look.cap, Math.min(look.cap, d))
}

export interface TodState {
  period: DayPeriod
  /** Degrees to turn the accent's hue */
  shift: number
  wash: { r: number; g: number; b: number; a: number }
}

/**
 * How things look at `now`. Between the key moments (dawn, sunrise, mid-morning,
 * late afternoon, sunset, dusk) the shift and wash blend smoothly, so nothing jumps.
 */
export function todState(now: Date, t: SunTimes, accentHue: number): TodState {
  const keys: [number, DayPeriod][] = [
    [t.dawn.getTime(), 'night'],
    [t.sunrise.getTime(), 'dawn'],
    [t.sunrise.getTime() + 150 * MIN, 'day'],
    [t.sunset.getTime() - 150 * MIN, 'day'],
    [t.sunset.getTime(), 'sunset'],
    [t.dusk.getTime(), 'night'],
  ]
  // Keep the key moments in order even on odd days (far north, wrong settings).
  for (let i = 1; i < keys.length; i++) if (keys[i][0] < keys[i - 1][0]) keys[i][0] = keys[i - 1][0]
  const x = now.getTime()
  const period = periodAt(now, t)
  const look = (p: DayPeriod) => ({ shift: shiftFor(LOOKS[p], accentHue), wash: LOOKS[p].wash })
  if (x <= keys[0][0] || x >= keys[keys.length - 1][0]) {
    const l = look('night')
    return { period, shift: l.shift, wash: { r: l.wash[0], g: l.wash[1], b: l.wash[2], a: l.wash[3] } }
  }
  let i = 0
  while (i < keys.length - 2 && x >= keys[i + 1][0]) i++
  const [t0, p0] = keys[i]
  const [t1, p1] = keys[i + 1]
  const f = t1 > t0 ? (x - t0) / (t1 - t0) : 1
  const a = look(p0)
  const b = look(p1)
  const mix = (u: number, v: number) => u + (v - u) * f
  return {
    period,
    shift: Math.round(mix(a.shift, b.shift) * 10) / 10,
    wash: {
      r: Math.round(mix(a.wash[0], b.wash[0])),
      g: Math.round(mix(a.wash[1], b.wash[1])),
      b: Math.round(mix(a.wash[2], b.wash[2])),
      a: Math.round(mix(a.wash[3], b.wash[3]) * 1000) / 1000,
    },
  }
}
