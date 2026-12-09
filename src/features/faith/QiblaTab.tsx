import { Compass, MapPin, Navigation } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, Card, Empty, cx } from '../../components/ui'
import { LOCALE, formatNumber, msg, t } from '../../i18n'
import type { Go } from '../../lib/hooks'
import { useLocation } from '../profile/useLocation'
import { compassPoint, distanceToKaaba, isFacing, normalize, qiblaBearing, unwrap } from './qibla'

type CompassStatus = 'off' | 'starting' | 'on' | 'denied' | 'none'

type OrientationEventWithCompass = DeviceOrientationEvent & { webkitCompassHeading?: number }
type OrientationCtor = { requestPermission?: () => Promise<'granted' | 'denied' | 'default'> }

/**
 * The phone's compass heading (degrees clockwise from north). iOS asks for
 * permission, which must happen inside a tap, so `start` is called from a button.
 */
function useCompass() {
  const [status, setStatus] = useState<CompassStatus>('off')
  // Unwrapped (continuous) rotation so the dial never spins the long way round.
  const [rot, setRot] = useState<number | null>(null)
  const stopRef = useRef<() => void>(() => {})
  const mounted = useRef(true)

  const stop = useCallback(() => {
    stopRef.current()
    stopRef.current = () => {}
  }, [])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      stop()
    }
  }, [stop])

  const listen = useCallback(
    (eventName: 'deviceorientation' | 'deviceorientationabsolute') => {
      let got = false
      const onEvent = (ev: Event) => {
        const e = ev as OrientationEventWithCompass
        let h: number | null = null
        if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) {
          h = e.webkitCompassHeading
        } else if (e.alpha !== null && (eventName === 'deviceorientationabsolute' || e.absolute)) {
          h = 360 - e.alpha
        }
        if (h === null) return
        // Allow for the screen being turned sideways.
        const heading = normalize(h + (screen.orientation?.angle ?? 0))
        if (!got) {
          got = true
          setStatus('on')
        }
        setRot((prev) => Math.round((prev === null ? heading : unwrap(prev, heading)) * 2) / 2)
      }
      window.addEventListener(eventName, onEvent)
      // Laptops often have the event but no sensor: give up if nothing arrives.
      const timer = window.setTimeout(() => {
        if (got) return
        window.removeEventListener(eventName, onEvent)
        setStatus('none')
      }, 2500)
      stopRef.current = () => {
        window.clearTimeout(timer)
        window.removeEventListener(eventName, onEvent)
      }
    },
    [],
  )

  const start = useCallback(() => {
    stop()
    setRot(null)
    if (typeof window.DeviceOrientationEvent === 'undefined') {
      setStatus('none')
      return
    }
    const Ctor = window.DeviceOrientationEvent as unknown as OrientationCtor
    setStatus('starting')
    if (typeof Ctor.requestPermission === 'function') {
      // iOS: must be called straight from the tap.
      Ctor.requestPermission()
        .then((r) => {
          if (!mounted.current) return
          if (r === 'granted') listen('deviceorientation')
          else setStatus('denied')
        })
        .catch(() => mounted.current && setStatus('denied'))
    } else if ('ondeviceorientationabsolute' in window) {
      listen('deviceorientationabsolute')
    } else {
      listen('deviceorientation')
    }
  }, [listen, stop])

  return { status, heading: rot === null ? null : normalize(rot), rot, start }
}

const kmFmt = new Intl.NumberFormat(LOCALE, { style: 'unit', unit: 'kilometer', maximumFractionDigits: 0 })

export function QiblaTab({ go }: { go: Go }) {
  const { settings: prayer, located } = useLocation()
  const { status, heading, rot, start } = useCompass()
  const bearing = located ? qiblaBearing(prayer.lat!, prayer.lng!) : 0
  const live = status === 'on' && heading !== null
  const facing = live && isFacing(heading, bearing)

  // A little buzz when you turn to face the Qibla (where supported).
  const wasFacing = useRef(false)
  useEffect(() => {
    if (facing && !wasFacing.current) navigator.vibrate?.(30)
    wasFacing.current = facing
  }, [facing])

  if (!located) {
    return (
      <Empty icon={<Compass size={36} />} title={t('Set your location first')}>
        {t('The Qibla direction is worked out from your location on this device, so it works offline.')}
        <div className="mt-4">
          <Button variant="primary" onClick={() => go('settings', { focus: 'location' })}>
            <MapPin size={15} /> {t('Set location')}
          </Button>
        </div>
      </Empty>
    )
  }

  const deg = Math.round(bearing)
  const point = compassPoint(bearing)
  const km = distanceToKaaba(prayer.lat!, prayer.lng!)

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
      <Card className="flex flex-col items-center">
        <p
          className={cx(
            'mb-4 min-h-6 text-center text-base font-semibold',
            facing ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200',
          )}
        >
          {live ? (facing ? t('You’re facing the Qibla') : turnHint(heading, bearing)) : t('Face {deg}° from north ({point})', { deg, point: t(point) })}
        </p>

        {/* Announce only the moment you face it, not every degree of turning. */}
        <span className="sr-only" aria-live="polite">
          {facing ? t('You’re facing the Qibla') : ''}
        </span>

        <Dial rotation={live ? -(rot ?? 0) : 0} bearing={bearing} live={live} facing={facing} />

        <div className="mt-5 flex flex-col items-center gap-2 text-center">
          {status === 'on' ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('Hold your phone flat, away from metal and magnets. Heading {deg}°.', { deg: Math.round(heading ?? 0) % 360 })}
            </p>
          ) : (
            <>
              <Button variant="primary" onClick={start} disabled={status === 'starting'}>
                <Navigation size={15} /> {status === 'starting' ? t('Starting…') : t('Start compass')}
              </Button>
              {status === 'denied' && (
                <p className="max-w-xs text-xs text-rose-600 dark:text-rose-400">
                  {t('Motion access was turned down. Allow it in Settings › Safari › Motion & Orientation Access, then try again.')}
                </p>
              )}
              {status === 'none' && (
                <p className="max-w-xs text-xs text-slate-500 dark:text-slate-400">
                  {t('No compass on this device. Use the direction above: {deg}° clockwise from north.', { deg })}
                </p>
              )}
              {status === 'off' && (
                <p className="max-w-xs text-xs text-slate-500 dark:text-slate-400">
                  {t('On a phone, the dial turns with you and shows when you’re facing the Qibla.')}
                </p>
              )}
            </>
          )}
        </div>
      </Card>

      <Card title={t('Qibla')}>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{t('Direction')}</dt>
            <dd className="text-2xl font-bold tabular-nums">{formatNumber(deg)}°</dd>
            <dd className="text-slate-500 capitalize dark:text-slate-400">{t(point)}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">{t('Distance to Makkah')}</dt>
            <dd className="font-semibold tabular-nums">{kmFmt.format(km)}</dd>
          </div>
          {prayer.place && (
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">{t('From')}</dt>
              <dd className="flex items-center gap-1 font-medium">
                <MapPin size={13} className="shrink-0 text-slate-400" /> {prayer.place}
              </dd>
            </div>
          )}
        </dl>
        <Button size="sm" variant="ghost" className="mt-3 -ms-2" onClick={() => go('settings', { focus: 'location' })}>
          <MapPin size={14} /> {t('Change location')}
        </Button>
      </Card>
    </div>
  )
}

/** Which way to turn, and how far. Left and right are the real ones, in either language. */
function turnHint(heading: number, bearing: number): string {
  const d = normalize(bearing - heading)
  const deg = Math.round(d > 180 ? 360 - d : d)
  return d > 180 ? t('Turn left {deg}°', { deg }) : t('Turn right {deg}°', { deg })
}

/** The dial's letters: north, east, south, west. */
const CARDINALS = [msg('N'), msg('E'), msg('S'), msg('W')]

/**
 * A compass dial. The ring turns (by `rotation`) so north on it matches real
 * north; the Kaaba sits on the ring at the Qibla bearing. The fixed mark at the
 * top is where the phone points. It's a picture of the real world, so it's never
 * mirrored in Arabic: east stays on the right.
 */
function Dial({ rotation, bearing, live, facing }: { rotation: number; bearing: number; live: boolean; facing: boolean }) {
  const C = 130
  const R = 118
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5)
  return (
    <div className="relative aspect-square w-full max-w-[280px]">
      <svg viewBox="0 0 260 260" className="absolute inset-0 h-full w-full" aria-hidden="true">
        {/* Where the phone points */}
        {live && (
          <path
            d={`M ${C - 9} 4 L ${C + 9} 4 L ${C} 18 Z`}
            className={cx('transition-colors', facing ? 'fill-emerald-500' : 'fill-slate-400 dark:fill-slate-500')}
          />
        )}
      </svg>
      <svg
        viewBox="0 0 260 260"
        className="absolute inset-0 h-full w-full"
        style={{ transform: `rotate(${rotation}deg)`, transition: 'transform 180ms linear' }}
        role="img"
        aria-label={t('Compass: the Qibla is {deg} degrees from north', { deg: Math.round(bearing) })}
      >
        <circle
          cx={C}
          cy={C}
          r={R}
          className={cx(
            'transition-colors',
            facing
              ? 'fill-emerald-50 stroke-emerald-500 dark:fill-emerald-500/10'
              : 'fill-slate-50 stroke-slate-200 dark:fill-slate-800/50 dark:stroke-slate-700',
          )}
          strokeWidth={2}
        />
        {ticks.map((a) => (
          <line
            key={a}
            x1={C}
            y1={C - R + 4}
            x2={C}
            y2={C - R + (a % 90 === 0 ? 16 : a % 30 === 0 ? 12 : 8)}
            transform={`rotate(${a} ${C} ${C})`}
            className={a % 30 === 0 ? 'stroke-slate-400 dark:stroke-slate-500' : 'stroke-slate-300 dark:stroke-slate-700'}
            strokeWidth={a % 90 === 0 ? 2 : 1}
          />
        ))}
        {CARDINALS.map((l, i) => (
          <text
            key={l}
            x={C}
            y={C - R + 32}
            transform={`rotate(${i * 90} ${C} ${C})`}
            textAnchor="middle"
            dominantBaseline="middle"
            className={cx('text-[15px] font-bold', i === 0 ? 'fill-rose-500' : 'fill-slate-500 dark:fill-slate-400')}
          >
            {t(l)}
          </text>
        ))}
        {/* Needle and Kaaba at the Qibla bearing */}
        <g transform={`rotate(${bearing} ${C} ${C})`}>
          <line
            x1={C}
            y1={C}
            x2={C}
            y2={C - R + 50}
            strokeWidth={4}
            strokeLinecap="round"
            className={facing ? 'stroke-emerald-500' : 'stroke-accent-500'}
          />
          <g transform={`translate(${C - 14} ${C - R + 22}) rotate(${-bearing - rotation} 14 14)`}>
            <rect width="28" height="28" rx="3" className="fill-slate-900 dark:fill-slate-950" />
            <rect y="7" width="28" height="4" className="fill-amber-400" />
            <rect x="0.5" y="0.5" width="27" height="27" rx="2.5" fill="none" className="stroke-slate-600" />
          </g>
        </g>
        <circle cx={C} cy={C} r={6} className={facing ? 'fill-emerald-500' : 'fill-accent-500'} />
      </svg>
    </div>
  )
}
