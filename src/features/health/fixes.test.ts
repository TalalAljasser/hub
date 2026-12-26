import 'fake-indexeddb/auto'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { db } from '../../db'
import { midSentence } from '../../lib/dates'
import type { PrayerSettings } from '../../lib/prayer'
import { DEFAULT_PRAYER } from '../../lib/prayer'
import { scheduleOnce } from '../../lib/push'
import { onBackAgain, type WhoopSummary } from '../../lib/whoop'
import { currentLink } from '../connect/linkCopy'
import { coachInput } from './coach'
import { nameAfterEstimate, readAmount, shiftDay } from './food'
import { newRecords } from './progress'
import { stopRest } from './RestTimer'
import { earlierBed, planNight } from './sleep'

vi.mock('../../lib/push', async (original) => ({ ...(await original<object>()), scheduleOnce: vi.fn(async () => {}) }))

describe('the coach’s strain', () => {
  it('counts a cycle that began before midnight', () => {
    const data: WhoopSummary = {
      connected: true,
      configured: true,
      workouts: [],
      updatedAt: 1,
      recovery: { score: 50, hrv: 60, rhr: 55, date: new Date(2026, 11, 26, 7).toISOString() },
      strain: { score: 16, date: new Date(2026, 11, 25, 23).toISOString() },
    }
    expect(coachInput(data, [], '2026-12-26')?.strain).toBe(16)
    expect(coachInput(data, [], '2026-12-27')).toBeNull()
  })
})

describe('newRecords for reps', () => {
  const before = [{ id: 'a', date: '2026-12-01', name: '', createdAt: 0, updatedAt: 0, sets: [{ exercise: 'Pull-up', reps: 8, weight: 10 }] }]
  it('needs an earlier set without weight to beat', () => {
    expect(newRecords(before, [{ exercise: 'Pull-up', reps: 5 }])).toEqual([])
  })
})

describe('typed meal numbers and names', () => {
  it('reads decimals and grouped thousands', () => {
    expect(readAmount('12.5')).toBe(13)
    expect(readAmount('12,5')).toBe(13)
    expect(readAmount('1,200')).toBe(1200)
  })
  it('keeps a name you typed', () => {
    expect(nameAfterEstimate('Mum’s kabsa', undefined, 'Rice')).toBe('Mum’s kabsa')
    expect(nameAfterEstimate('Mum’s kabsa', 'Rice', 'Chicken')).toBe('Mum’s kabsa')
    expect(nameAfterEstimate('', undefined, 'Rice')).toBe('Rice')
    expect(nameAfterEstimate('Rice', 'Rice', 'Chicken')).toBe('Chicken')
  })
})

describe('the Food tab’s day', () => {
  it('follows today unless another day is picked', () => {
    expect(shiftDay(null, '2026-12-26', -1)).toBe('2026-12-25')
    expect(shiftDay('2026-12-25', '2026-12-26', 1)).toBeNull()
    expect(shiftDay('2026-12-20', '2026-12-26', 1)).toBe('2026-12-21')
  })
})

describe('the rest timer', () => {
  it('stops with its notification, keeping the length', async () => {
    await db.kv.put({ key: 'rest-timer', value: { endsAt: Date.now() + 100_000, length: 180 } })
    await stopRest()
    expect((await db.kv.get('rest-timer'))?.value).toEqual({ endsAt: 0, length: 180 })
    expect(scheduleOnce).toHaveBeenCalledWith('rest-timer', null)
  })
})

describe('going to bed earlier', () => {
  let prayer: PrayerSettings
  beforeAll(() => {
    prayer = { ...DEFAULT_PRAYER, lat: 51.5074, lng: -0.1278, method: 'UmmAlQura' }
  })
  it('never suggests a time before the earliest bedtime', () => {
    const p = planNight({ night: '2026-06-20', needHours: 8, lead: 30, fajr: true, prayer, wakeTime: '07:00' })
    const got = earlierBed(p, 60)
    expect(got === null || got.at >= p.earliest).toBe(true)
    expect(p.earliest.getTime()).toBeGreaterThan(p.bedtime.getTime() - 60 * 60_000)
  })
  it('gives the real difference when there is only some room', () => {
    const bedtime = new Date(2026, 0, 1, 21, 20)
    expect(earlierBed({ bedtime, earliest: new Date(2026, 0, 1, 21) }, 60)?.minutes).toBe(20)
    expect(earlierBed({ bedtime, earliest: bedtime }, 60)).toBeNull()
    expect(earlierBed({ bedtime, earliest: new Date(2026, 0, 1, 19) }, 60)?.minutes).toBe(60)
  })
})

describe('saved secret links', () => {
  const copy = { url: 'u', made: 1 }
  it('shows only the current one, while on', () => {
    expect(currentLink(copy, { on: true, made: 1 })).toBe('u')
    expect(currentLink(copy, { on: true, made: 2 })).toBe('')
    expect(currentLink(copy, { on: false, made: 1 })).toBe('')
    expect(currentLink({ url: 'u' }, { on: true })).toBe('u')
    expect(currentLink({ url: 'u' }, { on: true, made: 2 })).toBe('')
  })
})

describe('day labels in a sentence', () => {
  it('lowercases only today, tomorrow and yesterday', () => {
    expect(midSentence('Today')).toBe('today')
    expect(midSentence('Mon, 15 Dec')).toBe('Mon, 15 Dec')
  })
})

describe('onBackAgain', () => {
  it('retries on reconnecting and coming back, until stopped', () => {
    const win = new EventTarget()
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', doc)
    const retry = vi.fn()
    const stop = onBackAgain(retry)
    win.dispatchEvent(new Event('online'))
    doc.dispatchEvent(new Event('visibilitychange'))
    expect(retry).toHaveBeenCalledTimes(2)
    stop()
    win.dispatchEvent(new Event('online'))
    expect(retry).toHaveBeenCalledTimes(2)
    vi.unstubAllGlobals()
  })
})
