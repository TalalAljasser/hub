import { describe, expect, it } from 'vitest'
import { fullyGraded, gpaTarget, parseTargets, targetsFor, whatDoINeed } from './grades'

describe('targetsFor', () => {
  it('lists letter grades from the scale, highest first, without F', () => {
    const t = targetsFor('letters', 4)
    expect(t.map((x) => x.label)).toEqual(['A', 'B+', 'B', 'C+', 'C', 'D+', 'D'])
    expect(t[0]).toEqual({ label: 'A', percent: 90, points: 4 })
  })

  it('has UK degree classes', () => {
    expect(targetsFor('classes', 4).map((x) => `${x.label} ${x.percent}`)).toEqual(['First 70', '2:1 60', '2:2 50', 'Third 40'])
  })

  it('takes your own percentages, tidied', () => {
    expect(targetsFor('custom', 4, [50, 70, 70, 0, 120, 65.5]).map((x) => x.label)).toEqual(['70%', '65.5%', '50%'])
    expect(parseTargets('70, 60 50%  abc 200')).toEqual([70, 60, 50])
    expect(parseTargets('62,5')).toEqual([62.5])
  })
})

describe('whatDoINeed', () => {
  const targets = targetsFor('custom', 4, [70, 60, 50, 40])

  it('works out the average needed on what’s left for each target', () => {
    // 40% of the course done at 65%: 26 points in; 60% still to come.
    const items = [{ weight: 40, score: 65 }, { weight: 60 }]
    const { remaining, rows } = whatDoINeed(items, targets)
    expect(remaining).toBe(60)
    expect(rows.map((r) => [r.label, r.status, r.score])).toEqual([
      ['70%', 'needed', 73.4],
      ['60%', 'needed', 56.7],
      ['50%', 'needed', 40],
      ['40%', 'needed', 23.4],
    ])
  })

  it('says when a target is already secured or out of reach', () => {
    // 80% of the course done at 60% = 48 points; 20% left.
    const items = [{ weight: 80, score: 60 }, { weight: 20 }]
    const rows = whatDoINeed(items, targetsFor('custom', 4, [70, 40])).rows
    expect(rows[0]).toMatchObject({ status: 'unreachable' }) // needs 110%
    expect(rows[1]).toMatchObject({ status: 'secured' }) // 48 ≥ 40 already
    expect(rows[1].score).toBeUndefined()
  })

  it('counts work not added yet as still to come', () => {
    const rows = whatDoINeed([{ weight: 30, score: 80 }], targetsFor('custom', 4, [70])).rows
    // 24 points in, 70 left to earn 46 more: 65.8% (rounded up).
    expect(rows[0]).toMatchObject({ status: 'needed', score: 65.8 })
  })

  it('says met or missed once everything is graded', () => {
    const items = [{ weight: 50, score: 70 }, { weight: 50, score: 50 }]
    expect(fullyGraded(items)).toBe(true)
    expect(whatDoINeed(items, targetsFor('custom', 4, [70, 60])).rows.map((r) => r.status)).toEqual(['missed', 'met'])
    expect(fullyGraded([{ weight: 50, score: 70 }])).toBe(false)
    expect(fullyGraded([])).toBe(false)
  })

  it('needs exactly 100% when that’s what it takes', () => {
    const rows = whatDoINeed([{ weight: 50, score: 80 }], targetsFor('custom', 4, [90])).rows
    expect(rows[0]).toMatchObject({ status: 'needed', score: 100 })
  })
})

describe('gpaTarget', () => {
  it('works out the average grade needed across the courses still going', () => {
    // 3 credits of A (4.0) done; 6 credits still going; aiming for 3.5 overall.
    const r = gpaTarget(
      [
        { credits: 3, fixed: 4 },
        { credits: 3, fixed: null },
        { credits: 3, fixed: null },
      ],
      3.5,
      4,
    )
    expect(r).toMatchObject({ status: 'needed', average: 3.25, openCourses: 2, openCredits: 6 })
    expect(r.band?.letter).toBe('B+')
  })

  it('is secured when even an F everywhere gets there, and unreachable above the top grade', () => {
    expect(gpaTarget([{ credits: 10, fixed: 4 }, { credits: 1, fixed: null }], 3.5, 4).status).toBe('secured')
    expect(gpaTarget([{ credits: 3, fixed: 2 }, { credits: 3, fixed: null }], 3.5, 4)).toMatchObject({ status: 'unreachable', average: 5 })
    // On the 5.0 scale the lowest grade is worth 1 point.
    expect(gpaTarget([{ credits: 3, fixed: 5 }, { credits: 3, fixed: null }], 3, 5)).toMatchObject({ status: 'secured', average: 1 })
  })

  it('says met or missed when nothing is open, and ignores courses without credits', () => {
    expect(gpaTarget([{ credits: 3, fixed: 3.5 }, { fixed: null }], 3.5, 4).status).toBe('met')
    expect(gpaTarget([{ credits: 3, fixed: 3 }], 3.5, 4).status).toBe('missed')
    expect(gpaTarget([{ fixed: null }], 3.5, 4).status).toBe('none')
  })
})
