import { describe, expect, it } from 'vitest'
import {
  buildDays,
  habitsVsRecovery,
  mean,
  mergeWhoop,
  pearson,
  sleepVsMood,
  spendByWeekday,
  spendVsMood,
  split,
  strengthWords,
  studyVsMood,
  type DayData,
} from './insights'

const money = (n: number) => `£${Math.round(n)}`

/** n days from 1 Sep 2026, filled in by `f`. */
function series(n: number, f: (i: number) => Partial<DayData>): DayData[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(2026, 8, 1 + i)
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    return { date, ...f(i) }
  })
}

describe('stats', () => {
  it('averages', () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5)
    expect(mean([])).toBeNaN()
  })

  it('correlates', () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1)
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1)
    expect(pearson([1, 1, 1], [1, 2, 3])).toBeNull()
    expect(pearson([1, 2], [1, 2])).toBeNull()
  })

  it('splits into two groups', () => {
    expect(split([[8, 4], [9, 5], [5, 2], [6, 3]], (h) => h >= 7)).toEqual({ yes: { mean: 4.5, n: 2 }, no: { mean: 2.5, n: 2 } })
  })

  it('says how strong a link is', () => {
    expect(strengthWords(0.05)).toBe('No real link yet')
    expect(strengthWords(-0.25)).toBe('A weak link')
    expect(strengthWords(0.4)).toBe('A moderate link')
    expect(strengthWords(0.8)).toBe('A strong link')
    expect(strengthWords(null)).toBe('No real link yet')
  })
})

describe('sleep and mood', () => {
  it('needs enough days', () => {
    expect(sleepVsMood(series(8, (i) => ({ sleep: i % 2 ? 8 : 5, mood: i % 2 ? 4 : 3 })))).toBeNull()
  })

  it('compares longer and shorter nights', () => {
    const days = series(20, (i) => (i % 2 ? { sleep: 8, mood: 4 + (i % 4 === 1 ? 1 : 0) } : { sleep: 5.5, mood: 3 }))
    const ins = sleepVsMood(days)!
    expect(ins.sentence).toBe('On days you slept 7h+, your mood averaged 4.5 vs 3.0 after shorter nights.')
    expect(ins.n).toBe(20)
    expect(ins.strength).toBe('A strong link')
    expect(ins.chart).toMatchObject({ kind: 'compare', max: 5, a: { n: 10 }, b: { n: 10 } })
  })

  it('moves the line when everyone sleeps on one side of 7h', () => {
    const days = series(12, (i) => ({ sleep: i % 2 ? 6.8 : 6.2, mood: i % 2 ? 4 : 3 }))
    expect(sleepVsMood(days)?.sentence).toMatch(/slept 6h 30m\+/)
  })

  it('says when there’s no difference', () => {
    const days = series(12, (i) => ({ sleep: i % 2 ? 8 : 6, mood: 4 }))
    expect(sleepVsMood(days)?.sentence).toMatch(/about the same/)
  })
})

describe('study and mood', () => {
  it('counts days without study as none', () => {
    const days = series(14, (i) => ({ mood: i < 7 ? 4 : 3, study: i < 7 ? 90 : undefined }))
    expect(studyVsMood(days)?.sentence).toBe('On days you studied 1h or more, your mood averaged 4.0 vs 3.0 on other days.')
  })

  it('stays quiet without any study', () => {
    expect(studyVsMood(series(14, () => ({ mood: 3 })))).toBeNull()
  })
})

describe('spending', () => {
  it('finds the big and small days of the week', () => {
    // 1 Sep 2026 is a Tuesday. Saturdays £40, Tuesdays nothing, other days £10.
    const days = series(28, (i) => {
      const wd = (new Date(2026, 8, 1 + i).getDay() + 6) % 7
      return { spend: wd === 5 ? 40 : wd === 1 ? 0 : 10 }
    })
    const ins = spendByWeekday(days, money, '2026-09-29')!
    expect(ins.sentence).toBe('You spend most on Saturdays (about £40) and least on Tuesdays (£0).')
    expect(ins.chart).toMatchObject({ kind: 'weekdays', high: 5, low: 1 })
  })

  it('waits for three weeks of spending', () => {
    expect(spendByWeekday(series(14, () => ({ spend: 10 })), money, '2026-09-15')).toBeNull()
  })

  it('leaves out today, which isn’t over yet', () => {
    const days = series(29, (i) => ({ spend: i === 28 ? 500 : 10 }))
    expect(spendByWeekday(days, money, '2026-09-29')?.sentence).toBe('Your spending is fairly even through the week (about £10 a day).')
  })

  it('compares good and other days', () => {
    const days = series(16, (i) => (i % 2 ? { mood: 5, spend: 10 } : { mood: 2, spend: i % 4 ? 40 : undefined }))
    expect(spendVsMood(days, money)?.sentence).toBe('On good days (mood 4–5) you spent £10 on average, vs £20 on other days.')
  })
})

describe('habits and recovery', () => {
  it('looks at recovery the morning after', () => {
    const days = series(30, (i) => ({ habits: i % 2 ? 1 : 0.3, recovery: i % 2 ? 40 : 75 }))
    // Odd days: all habits; the next (even) day recovers 75%.
    expect(habitsVsRecovery(days)?.sentence).toBe('The morning after you finished all your habits, recovery averaged 75% vs 40%.')
  })
})

describe('buildDays', () => {
  it('collects each day from every source', () => {
    const days = buildDays(
      {
        journal: [{ date: '2026-09-02', mood: 4 }, { date: '2026-08-01', mood: 2 }],
        healthDays: [{ date: '2026-09-02', sleepHours: 7.5 }],
        whoopDays: { '2026-09-02': { sleep: 6.9, recovery: 70 }, '2026-09-03': { sleep: 8, recovery: 80 } },
        study: [{ start: new Date(2026, 8, 2, 10).getTime(), minutes: 30 }, { start: new Date(2026, 8, 2, 15).getTime(), minutes: 45 }],
        expenses: [
          { date: '2026-09-02', amount: 12, currency: 'GBP' },
          { date: '2026-09-02', amount: 5, currency: 'EUR' },
          { date: '2026-09-02', amount: -20, currency: 'GBP' },
          { date: '2026-09-02', amount: 100, currency: 'GBP', excluded: 1 },
        ],
        currency: 'GBP',
        habits: [
          { id: 'h1', target: 1, archived: 0, createdAt: new Date(2026, 0, 1).getTime() },
          { id: 'h2', target: 8, archived: 0, createdAt: new Date(2026, 0, 1).getTime() },
          { id: 'h3', target: 1, archived: 1, createdAt: 0 },
        ],
        habitLogs: [
          { habitId: 'h1', date: '2026-09-02', count: 1 },
          { habitId: 'h2', date: '2026-09-02', count: 3 },
        ],
      },
      '2026-09-01',
      '2026-09-30',
    )
    expect(days).toEqual([
      { date: '2026-09-02', mood: 4, sleep: 7.5, recovery: 70, study: 75, spend: 12, habits: 0.5 },
      { date: '2026-09-03', sleep: 8, recovery: 80 },
    ])
  })
})

describe('mergeWhoop', () => {
  it('records new numbers and reports no change otherwise', () => {
    const a = mergeWhoop({}, { sleep: { hours: 7.2, day: '2026-09-02' }, recovery: { score: 66, day: '2026-09-02' } })
    expect(a).toEqual({ '2026-09-02': { sleep: 7.2, recovery: 66 } })
    expect(mergeWhoop(a!, { sleep: { hours: 7.2, day: '2026-09-02' }, recovery: { score: 66, day: '2026-09-02' } })).toBeNull()
    expect(mergeWhoop(a!, { recovery: { score: 70, day: null } })).toBeNull()
  })

  it('keeps about a year', () => {
    const many: Record<string, { recovery: number }> = {}
    for (let i = 0; i < 400; i++) many[`2025-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`] = { recovery: 50 }
    const next = mergeWhoop(many, { recovery: { score: 60, day: '2026-09-02' } })!
    expect(Object.keys(next)).toHaveLength(400)
    expect(next['2026-09-02']).toEqual({ recovery: 60 })
  })
})
