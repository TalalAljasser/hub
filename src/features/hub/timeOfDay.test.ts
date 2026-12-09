import { describe, expect, it } from 'vitest'
import { hexHue, hueDelta, periodAt, sunTimes, todState } from './timeOfDay'

const at = (hhmm: string) => new Date(`2026-12-09T${hhmm}:00`)
const prayers = [
  { key: 'fajr', time: at('06:10') },
  { key: 'sunrise', time: at('07:55') },
  { key: 'dhuhr', time: at('11:55') },
  { key: 'asr', time: at('13:35') },
  { key: 'maghrib', time: at('15:52') },
  { key: 'isha', time: at('17:40') },
]

describe('sunTimes', () => {
  it('uses Fajr and Isha when faith features are on', () => {
    const t = sunTimes(at('12:00'), prayers, true)
    expect(t.dawn).toEqual(at('06:10'))
    expect(t.dusk).toEqual(at('17:40'))
  })
  it('uses sunrise and sunset only when they are off', () => {
    const t = sunTimes(at('12:00'), prayers, false)
    expect(t.dawn).toEqual(at('06:55'))
    expect(t.sunrise).toEqual(at('07:55'))
    expect(t.sunset).toEqual(at('15:52'))
    expect(t.dusk).toEqual(at('17:07'))
  })
  it('falls back to fixed times without a location', () => {
    const t = sunTimes(at('12:00'), null, true)
    expect(t.sunrise).toEqual(at('06:30'))
    expect(t.sunset).toEqual(at('18:00'))
  })
})

describe('periodAt', () => {
  const t = sunTimes(at('12:00'), prayers, true)
  it('splits the day into dawn, day, sunset and night', () => {
    expect(periodAt(at('03:00'), t)).toBe('night')
    expect(periodAt(at('06:30'), t)).toBe('dawn')
    expect(periodAt(at('09:00'), t)).toBe('dawn')
    expect(periodAt(at('10:00'), t)).toBe('day')
    expect(periodAt(at('14:30'), t)).toBe('sunset')
    expect(periodAt(at('17:00'), t)).toBe('sunset')
    expect(periodAt(at('20:00'), t)).toBe('night')
  })
})

describe('hues', () => {
  it('reads the hue of a colour', () => {
    expect(hexHue('#007AFF')).toBeGreaterThan(250)
    expect(hexHue('#007AFF')).toBeLessThan(265)
    expect(hexHue('#B4552F')).toBeGreaterThan(30)
    expect(hexHue('#B4552F')).toBeLessThan(50)
  })
  it('goes the short way round', () => {
    expect(hueDelta(350, 10)).toBe(20)
    expect(hueDelta(10, 350)).toBe(-20)
    expect(hueDelta(0, 180)).toBe(-180)
  })
})

describe('todState', () => {
  const t = sunTimes(at('12:00'), prayers, false)
  const blue = hexHue('#007AFF')
  it('leaves the accent alone in the middle of the day', () => {
    const s = todState(at('11:30'), t, blue)
    expect(s.period).toBe('day')
    expect(s.shift).toBe(0)
  })
  it('turns the accent at night, within its cap', () => {
    const s = todState(at('22:00'), t, blue)
    expect(s.period).toBe('night')
    expect(Math.abs(s.shift)).toBeGreaterThan(0)
    expect(Math.abs(s.shift)).toBeLessThanOrEqual(35)
  })
  it('blends smoothly between moments', () => {
    const a = todState(at('15:00'), t, blue)
    const b = todState(at('15:30'), t, blue)
    const c = todState(at('15:52'), t, blue)
    expect(a.wash.a).toBeLessThan(b.wash.a)
    expect(b.wash.a).toBeLessThanOrEqual(c.wash.a)
    expect(c.wash.r).toBe(255)
  })
})
