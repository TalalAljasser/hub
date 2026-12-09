import { describe, expect, it } from 'vitest'
import { addToHistory, baselineOf, coach } from './coach'

describe('coach', () => {
  it('follows recovery: push, normal, easy, rest', () => {
    expect(coach({ recovery: 80 }).level).toBe('push')
    expect(coach({ recovery: 67 }).level).toBe('push')
    expect(coach({ recovery: 55 }).level).toBe('normal')
    expect(coach({ recovery: 34 }).level).toBe('normal')
    expect(coach({ recovery: 25 }).level).toBe('easy')
    expect(coach({ recovery: 12 }).level).toBe('rest')
  })

  it('puts what to do first, then why', () => {
    const a = coach({ recovery: 80 })
    expect(a.headline).toBe('A good day to push')
    expect(a.points[0]).toMatch(/hard session/)
    expect(a.points[1]).toBe('Recovery is 80%, in the green.')
    expect(a.bedEarlier).toBe(0)
  })

  it('steps down once when HRV is low or resting heart rate is up compared with usual', () => {
    expect(coach({ recovery: 80, hrv: 60, usual: { hrv: 80 } }).level).toBe('normal')
    expect(coach({ recovery: 80, rhr: 58, usual: { rhr: 52 } }).level).toBe('normal')
    const both = coach({ recovery: 80, hrv: 50, rhr: 60, usual: { hrv: 80, rhr: 52 } })
    expect(both.level).toBe('normal')
    expect(both.points.filter((p) => /usual/.test(p))).toHaveLength(2)
    expect(coach({ recovery: 80, hrv: 70, usual: { hrv: 80 } }).level).toBe('push')
    expect(coach({ recovery: 15, hrv: 40, usual: { hrv: 80 } }).level).toBe('rest')
  })

  it('takes short sleep into account and suggests bed earlier', () => {
    const a = coach({ recovery: 75, sleepHours: 6, needHours: 8 })
    expect(a.level).toBe('normal')
    expect(a.sleepDebt).toBe(2)
    expect(a.bedEarlier).toBe(90)
    const b = coach({ recovery: 40, sleepHours: 6.8, needHours: 8 })
    expect(b.level).toBe('easy')
    expect(b.bedEarlier).toBe(75)
    const c = coach({ recovery: 75, sleepHours: 7.4, needHours: 8 })
    expect(c.level).toBe('push')
    expect(c.bedEarlier).toBe(45)
    expect(c.points.some((p) => p.includes('36 m less'))).toBe(true)
  })

  it('says go to bed earlier on easy and rest days anyway', () => {
    expect(coach({ recovery: 25, sleepHours: 8, needHours: 8 }).bedEarlier).toBe(30)
  })

  it('says when today’s strain is already enough', () => {
    expect(coach({ recovery: 25, strain: 11.2 }).points[0]).toBe('You’ve already reached a strain of 11.2: that’s enough for today.')
    expect(coach({ recovery: 80, strain: 11.2 }).points[0]).not.toMatch(/strain/)
  })
})

describe('usual numbers', () => {
  const day = (date: string, hrv: number, rhr: number) => ({ date, recovery: 50, hrv, rhr })

  it('keeps one entry per day, newest last, up to a limit', () => {
    let h = addToHistory([], day('2026-12-02', 50, 55))
    h = addToHistory(h, day('2026-12-01', 60, 50))
    h = addToHistory(h, day('2026-12-02', 70, 52))
    expect(h.map((d) => [d.date, d.hrv])).toEqual([
      ['2026-12-01', 60],
      ['2026-12-02', 70],
    ])
    expect(addToHistory(h, day('2026-12-03', 1, 1), 2).map((d) => d.date)).toEqual(['2026-12-02', '2026-12-03'])
  })

  it('needs four earlier days, and uses the median', () => {
    const h = [day('2026-12-01', 60, 50), day('2026-12-02', 80, 52), day('2026-12-03', 70, 54), day('2026-12-04', 200, 60), day('2026-12-05', 10, 40)]
    expect(baselineOf(h.slice(0, 3), '2026-12-09')).toBeUndefined()
    expect(baselineOf(h, '2026-12-09')).toEqual({ hrv: 70, rhr: 52 })
    // Today's own numbers don't count towards "usual".
    expect(baselineOf(h, '2026-12-05')).toEqual({ hrv: 75, rhr: 53 })
  })
})
