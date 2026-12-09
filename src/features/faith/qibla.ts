import { msg } from '../../i18n'

/** The Kaaba in Makkah. */
export const KAABA = { lat: 21.4225, lng: 39.8262 } as const

const EARTH_RADIUS_KM = 6371
const rad = (deg: number) => (deg * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

/** Any angle -> 0 (inclusive) to 360 (exclusive). */
export function normalize(angle: number): number {
  return ((angle % 360) + 360) % 360
}

/**
 * Great-circle initial bearing from a place to the Kaaba, in degrees clockwise
 * from true north (0-360).
 */
export function qiblaBearing(lat: number, lng: number): number {
  const lat1 = rad(lat)
  const lat2 = rad(KAABA.lat)
  const dLng = rad(KAABA.lng - lng)
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  return normalize(deg(Math.atan2(y, x)))
}

/** Distance to the Kaaba along the earth's surface, in km (haversine). */
export function distanceToKaaba(lat: number, lng: number): number {
  const dLat = rad(KAABA.lat - lat)
  const dLng = rad(KAABA.lng - lng)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat)) * Math.cos(rad(KAABA.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

const POINTS = [msg('north'), msg('north-east'), msg('east'), msg('south-east'), msg('south'), msg('south-west'), msg('west'), msg('north-west')]

/** 244 -> 'south-west' (nearest of the eight compass points; English, show with t()). */
export function compassPoint(bearing: number): string {
  return POINTS[Math.round(normalize(bearing) / 45) % 8]
}

/** Signed shortest turn from `from` to `to`, in degrees (-180 to 180). */
export function angleDiff(from: number, to: number): number {
  const d = normalize(to - from)
  return d > 180 ? d - 360 : d
}

/** Is the phone pointing at the Qibla, give or take `tolerance` degrees? */
export function isFacing(heading: number, bearing: number, tolerance = 5): boolean {
  return Math.abs(angleDiff(heading, bearing)) <= tolerance
}

/**
 * Keep a rotation continuous so a CSS transition never spins the long way round
 * (e.g. 359° -> 1° should turn 2°, not 358°). `prev` is the last unwrapped value.
 */
export function unwrap(prev: number, next: number): number {
  return prev + angleDiff(prev, next)
}
