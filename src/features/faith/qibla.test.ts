import { describe, expect, it } from 'vitest'
import { angleDiff, compassPoint, distanceToKaaba, isFacing, normalize, qiblaBearing, unwrap } from './qibla'

describe('qiblaBearing', () => {
  it('points south-west from Riyadh', () => {
    const b = qiblaBearing(24.7136, 46.6753)
    expect(b).toBeGreaterThan(242)
    expect(b).toBeLessThan(246)
    expect(compassPoint(b)).toBe('south-west')
  })

  it('points south-east from London', () => {
    const b = qiblaBearing(51.5074, -0.1278)
    expect(b).toBeGreaterThan(118)
    expect(b).toBeLessThan(120)
    expect(compassPoint(b)).toBe('south-east')
  })

  it('points north-east from New York (great circle, not the rhumb line)', () => {
    const b = qiblaBearing(40.7128, -74.006)
    expect(b).toBeGreaterThan(57)
    expect(b).toBeLessThan(60)
  })

  it('points north from just south of the Kaaba', () => {
    expect(qiblaBearing(21, 39.8262)).toBeCloseTo(0, 5)
  })
})

describe('distanceToKaaba', () => {
  it('is about 790 km from Riyadh', () => {
    expect(distanceToKaaba(24.7136, 46.6753)).toBeGreaterThan(770)
    expect(distanceToKaaba(24.7136, 46.6753)).toBeLessThan(810)
  })

  it('is about 4,790 km from London', () => {
    expect(distanceToKaaba(51.5074, -0.1278)).toBeGreaterThan(4700)
    expect(distanceToKaaba(51.5074, -0.1278)).toBeLessThan(4850)
  })

  it('is zero at the Kaaba', () => {
    expect(distanceToKaaba(21.4225, 39.8262)).toBeCloseTo(0, 6)
  })
})

describe('compass helpers', () => {
  it('names the nearest compass point', () => {
    expect(compassPoint(0)).toBe('north')
    expect(compassPoint(359)).toBe('north')
    expect(compassPoint(90)).toBe('east')
    expect(compassPoint(200)).toBe('south')
    expect(compassPoint(300)).toBe('north-west')
  })

  it('normalizes angles', () => {
    expect(normalize(-10)).toBe(350)
    expect(normalize(370)).toBe(10)
    expect(normalize(360)).toBe(0)
  })

  it('finds the shortest turn', () => {
    expect(angleDiff(350, 10)).toBe(20)
    expect(angleDiff(10, 350)).toBe(-20)
    expect(angleDiff(0, 180)).toBe(180)
    expect(angleDiff(244, 244)).toBe(0)
  })

  it('knows when you face the Qibla, within 5 degrees', () => {
    expect(isFacing(240, 244)).toBe(true)
    expect(isFacing(249, 244)).toBe(true)
    expect(isFacing(250, 244)).toBe(false)
    expect(isFacing(358, 2)).toBe(true)
  })

  it('keeps rotations continuous across north', () => {
    expect(unwrap(359, 1)).toBe(361)
    expect(unwrap(-1, 359)).toBe(-1)
    expect(unwrap(720, 10)).toBe(730)
    expect(unwrap(10, 350)).toBe(-10)
  })
})
