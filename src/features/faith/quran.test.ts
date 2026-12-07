import { describe, expect, it } from 'vitest'
import type { QuranLog } from '../../types'
import { applyReading, khatmaPercent, lastDays, lastKnownPage, quranStreak } from './quran'

const log = (date: string, pages: number, lastPage?: number): QuranLog => ({
  id: `q-${date}`,
  date,
  pages,
  lastPage,
  updatedAt: 0,
})

const TODAY = '2026-12-07'

describe('quranStreak', () => {
  it('is zero with no reading', () => {
    expect(quranStreak([], TODAY)).toBe(0)
  })

  it('counts today when read', () => {
    expect(quranStreak([log('2026-12-05', 2), log('2026-12-06', 4), log(TODAY, 1)], TODAY)).toBe(3)
  })

  it('runs from yesterday when today has no reading yet', () => {
    expect(quranStreak([log('2026-12-05', 2), log('2026-12-06', 4)], TODAY)).toBe(2)
    expect(quranStreak([log('2026-12-05', 2), log('2026-12-06', 4), log(TODAY, 0)], TODAY)).toBe(2)
  })

  it('stops at a gap', () => {
    expect(quranStreak([log('2026-12-03', 5), log('2026-12-05', 2), log('2026-12-06', 4)], TODAY)).toBe(2)
    expect(quranStreak([log('2026-12-05', 2)], TODAY)).toBe(0)
  })

  it('crosses month and year boundaries', () => {
    const logs = [log('2026-12-30', 1), log('2026-12-31', 1), log('2027-01-01', 1)]
    expect(quranStreak(logs, '2027-01-01')).toBe(3)
  })
})

describe('lastDays', () => {
  it('lists the last seven days, oldest first, including empty days', () => {
    const days = lastDays([log('2026-12-01', 3), log('2026-12-06', 4), log(TODAY, 2)], TODAY)
    expect(days).toHaveLength(7)
    expect(days[0]).toEqual({ date: '2026-12-01', pages: 3 })
    expect(days[5]).toEqual({ date: '2026-12-06', pages: 4 })
    expect(days[6]).toEqual({ date: TODAY, pages: 2 })
    expect(days[3].pages).toBe(0)
  })
})

describe('khatma progress', () => {
  it('uses the latest page reached by date', () => {
    const logs = [log('2026-12-01', 3, 50), log('2026-12-05', 2, 60), log('2026-12-06', 4)]
    expect(lastKnownPage(logs)).toBe(60)
    expect(lastKnownPage(logs, '2026-12-05', true)).toBe(50)
    expect(lastKnownPage(logs, '2026-12-05')).toBe(60)
    expect(lastKnownPage([])).toBeUndefined()
  })

  it('turns the page into a percentage', () => {
    expect(khatmaPercent(undefined)).toBe(0)
    expect(khatmaPercent(302)).toBe(50)
    expect(khatmaPercent(604)).toBe(100)
    expect(khatmaPercent(151)).toBe(25)
  })
})

describe('applyReading', () => {
  it('adds pages and moves the page reached along', () => {
    expect(applyReading(undefined, 100, { add: 1 })).toEqual({ pages: 1, lastPage: 101 })
    expect(applyReading({ pages: 1, lastPage: 101 }, 100, { add: 5 })).toEqual({ pages: 6, lastPage: 106 })
  })

  it('starts from page 1 when no page is on record', () => {
    expect(applyReading(undefined, undefined, { add: 5 })).toEqual({ pages: 5, lastPage: 5 })
  })

  it('wraps into a new khatma after page 604', () => {
    expect(applyReading(undefined, 602, { add: 5 })).toEqual({ pages: 5, lastPage: 3 })
  })

  it('takes pages away without going below zero', () => {
    expect(applyReading({ pages: 2, lastPage: 102 }, 100, { add: -1 })).toEqual({ pages: 1, lastPage: 101 })
    expect(applyReading({ pages: 0, lastPage: 100 }, 100, { add: -1 })).toEqual({ pages: 0, lastPage: 100 })
  })

  it('goes back to nothing read when the first pages are taken away', () => {
    expect(applyReading({ pages: 1, lastPage: 1 }, undefined, { add: -1 })).toEqual({ pages: 0, lastPage: undefined })
    expect(applyReading({ pages: 2, lastPage: 2 }, undefined, { add: -1 })).toEqual({ pages: 1, lastPage: 1 })
  })

  it('goes back into the last khatma when taking away past page 1', () => {
    expect(applyReading({ pages: 1, lastPage: 1 }, 604, { add: -1 })).toEqual({ pages: 0, lastPage: 604 })
  })

  it('works out pages from the page reached', () => {
    expect(applyReading(undefined, 112, { reached: 120 })).toEqual({ pages: 8, lastPage: 120 })
    expect(applyReading({ pages: 3, lastPage: 115 }, 112, { reached: 120 })).toEqual({ pages: 8, lastPage: 120 })
  })

  it('works back from today when the day before is unknown', () => {
    expect(applyReading({ pages: 3, lastPage: 13 }, undefined, { reached: 20 })).toEqual({ pages: 10, lastPage: 20 })
  })

  it('keeps today’s pages when only the position is set', () => {
    expect(applyReading(undefined, undefined, { reached: 300 })).toEqual({ pages: 0, lastPage: 300 })
    expect(applyReading({ pages: 4 }, 500, { reached: 2 })).toEqual({ pages: 4, lastPage: 2 })
  })

  it('keeps the page inside the mushaf', () => {
    expect(applyReading(undefined, undefined, { reached: 900 }).lastPage).toBe(604)
    expect(applyReading(undefined, undefined, { reached: 0 }).lastPage).toBe(1)
  })
})
