import { describe, expect, it } from 'vitest'
import { busyUntil, fitPlan, freeGaps, hhmm, lengthWords, roundUp, timeline, toMinutes } from './plan'

describe('an event past midnight', () => {
  const e = (end?: string, endDate?: string) => ({ date: '2026-12-09', end, endDate })
  it('is busy for the rest of the day', () => {
    expect(busyUntil(e('00:30', '2026-12-10'), 19 * 60)).toBe(24 * 60)
    expect(busyUntil(e('00:30'), 19 * 60)).toBe(24 * 60)
  })
  it('leaves ordinary events as they were', () => {
    expect(busyUntil(e('20:00'), 19 * 60)).toBe(20 * 60)
    expect(busyUntil(e('19:00'), 19 * 60)).toBe(19 * 60 + 15)
    expect(busyUntil(e(), 19 * 60)).toBe(20 * 60)
  })
})

describe('times', () => {
  it('reads HH:mm and rejects anything else', () => {
    expect(toMinutes('09:30')).toBe(570)
    expect(toMinutes(' 23:59 ')).toBe(1439)
    expect(toMinutes('9:30')).toBeNull()
    expect(toMinutes('24:00')).toBeNull()
    expect(toMinutes(null)).toBeNull()
  })
  it('writes minutes back, clamped to the day', () => {
    expect(hhmm(570)).toBe('09:30')
    expect(hhmm(-5)).toBe('00:00')
    expect(hhmm(2000)).toBe('23:59')
  })
  it('rounds up to the quarter hour', () => {
    expect(roundUp(601)).toBe(615)
    expect(roundUp(600)).toBe(600)
  })
  it('says lengths in words', () => {
    expect(lengthWords(45)).toBe('45 min')
    expect(lengthWords(60)).toBe('1h')
    expect(lengthWords(90)).toBe('1h 30m')
  })
})

describe('freeGaps', () => {
  it('finds the time between busy things, ignoring overlaps and short gaps', () => {
    const busy = [
      { start: 600, end: 660 },
      { start: 650, end: 700 },
      { start: 710, end: 720 },
      { start: 900, end: 960 },
    ]
    expect(freeGaps(busy, 540, 1080)).toEqual([
      { start: 540, end: 600 },
      { start: 720, end: 900 },
      { start: 960, end: 1080 },
    ])
  })
  it('ignores things outside the day and gives the whole day when free', () => {
    expect(freeGaps([{ start: 100, end: 200 }], 540, 600)).toEqual([{ start: 540, end: 600 }])
    expect(freeGaps([{ start: 500, end: 1200 }], 540, 1080)).toEqual([])
  })
})

describe('fitPlan', () => {
  const gaps = [
    { start: 540, end: 600 },
    { start: 720, end: 900 },
  ]
  const refs = new Set(['t1', 't2', 't3', 't4'])

  it('keeps blocks that start in a gap and cuts them at its end', () => {
    const out = fitPlan(
      [
        { task: 't1', start: '09:00', minutes: 90 },
        { task: 't2', start: '12:00', minutes: 30 },
      ],
      gaps,
      refs,
    )
    expect(out).toEqual([
      { ref: 't1', start: 540, end: 600 },
      { ref: 't2', start: 720, end: 750 },
    ])
  })

  it('drops unknown tasks, repeats, bad times and blocks outside the gaps', () => {
    const out = fitPlan(
      [
        { task: 'zz', start: '09:00', minutes: 30 },
        { task: 't1', start: '10:30', minutes: 30 },
        { task: 't2', start: 'later', minutes: 30 },
        { task: 't3', start: '12:00', minutes: 0 },
        { task: 't4', start: '12:00', minutes: 30 },
        { task: 't4', start: '13:00', minutes: 30 },
      ],
      gaps,
      refs,
    )
    expect(out).toEqual([{ ref: 't4', start: 720, end: 750 }])
  })

  it('pushes overlapping blocks back and drops ones with no room left', () => {
    const out = fitPlan(
      [
        { task: 't1', start: '12:00', minutes: 60 },
        { task: 't2', start: '12:30', minutes: 60 },
        { task: 't3', start: '09:55', minutes: 30 },
      ],
      gaps,
      refs,
    )
    expect(out).toEqual([
      { ref: 't1', start: 720, end: 780 },
      { ref: 't2', start: 780, end: 840 },
    ])
  })

  it('copes with nonsense', () => {
    expect(fitPlan(null, gaps, refs)).toEqual([])
    expect(fitPlan([null, 3, 'x'], gaps, refs)).toEqual([])
  })
})

describe('timeline', () => {
  it('puts fixed things and tasks in time order, tasks after a fixed thing at the same time', () => {
    const out = timeline([{ start: 720, end: 780, label: 'Lunch', kind: 'event' }], [{ ref: 't1', start: 720, end: 750, label: 'Essay' }])
    expect(out.map((x) => x.label)).toEqual(['Lunch', 'Essay'])
    expect(out[1]).toMatchObject({ kind: 'task', ref: 't1' })
  })
})
