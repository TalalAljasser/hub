import { describe, expect, it } from 'vitest'
import { bandForPercent, bandForPoints, convertPoints, courseGrade, coursePoints, gpa, neededForTarget, parseScore } from './grades'

describe('bandForPercent', () => {
  it('maps the 5.0 scale', () => {
    const cases: [number, number, string][] = [
      [100, 5, 'A+'],
      [95, 5, 'A+'],
      [94.9, 4.75, 'A'],
      [90, 4.75, 'A'],
      [89, 4.5, 'B+'],
      [85, 4.5, 'B+'],
      [84, 4, 'B'],
      [80, 4, 'B'],
      [79, 3.5, 'C+'],
      [75, 3.5, 'C+'],
      [74, 3, 'C'],
      [70, 3, 'C'],
      [69, 2.5, 'D+'],
      [65, 2.5, 'D+'],
      [64, 2, 'D'],
      [60, 2, 'D'],
      [59.9, 1, 'F'],
      [0, 1, 'F'],
    ]
    for (const [pct, points, letter] of cases) expect(bandForPercent(pct, 5), `${pct}%`).toMatchObject({ points, letter })
  })

  it('maps the 4.0 scale', () => {
    const cases: [number, number, string][] = [
      [100, 4, 'A'],
      [90, 4, 'A'],
      [89, 3.5, 'B+'],
      [85, 3.5, 'B+'],
      [84, 3, 'B'],
      [80, 3, 'B'],
      [79, 2.5, 'C+'],
      [75, 2.5, 'C+'],
      [74, 2, 'C'],
      [70, 2, 'C'],
      [69, 1.5, 'D+'],
      [65, 1.5, 'D+'],
      [64, 1, 'D'],
      [60, 1, 'D'],
      [59, 0, 'F'],
      [0, 0, 'F'],
    ]
    for (const [pct, points, letter] of cases) expect(bandForPercent(pct, 4), `${pct}%`).toMatchObject({ points, letter })
  })

  it('ignores float noise at band edges', () => {
    expect(bandForPercent(89.99999999, 4).letter).toBe('A')
  })
})

describe('bandForPoints', () => {
  it('finds the letter for set grade points', () => {
    expect(bandForPoints(4.75, 5).letter).toBe('A')
    expect(bandForPoints(5, 5).letter).toBe('A+')
    expect(bandForPoints(3.7, 4).letter).toBe('B+')
    expect(bandForPoints(0, 4).letter).toBe('F')
    expect(bandForPoints(0.5, 5).letter).toBe('F')
  })
})

describe('courseGrade', () => {
  it('averages graded work by weight', () => {
    const g = courseGrade([
      { weight: 20, score: 80 },
      { weight: 30, score: 90 },
      { weight: 50 },
    ])
    expect(g.percent).toBe(86)
    expect(g.gradedWeight).toBe(50)
    expect(g.totalWeight).toBe(100)
  })

  it('is null with nothing graded', () => {
    expect(courseGrade([{ weight: 40 }]).percent).toBeNull()
    expect(courseGrade([]).percent).toBeNull()
  })

  it('skips zero-weight items', () => {
    expect(courseGrade([{ weight: 0, score: 10 }, { weight: 10, score: 70 }]).percent).toBe(70)
  })
})

describe('neededForTarget', () => {
  it('works out the average needed on the rest', () => {
    // 50% graded at 86 → earned 43 points; 90 overall needs 47 more from 50% → 94
    const n = neededForTarget([{ weight: 20, score: 80 }, { weight: 30, score: 90 }, { weight: 50 }], 90)
    expect(n).toEqual({ score: 94, remaining: 50 })
  })

  it('counts work not added yet as the rest of the course', () => {
    const n = neededForTarget([{ weight: 40, score: 100 }], 70)
    expect(n).toEqual({ score: 50, remaining: 60 })
  })

  it('can be out of reach or already secured', () => {
    expect(neededForTarget([{ weight: 80, score: 50 }], 90)!.score).toBe(250)
    expect(neededForTarget([{ weight: 80, score: 100 }], 50)!.score).toBeLessThan(0)
  })

  it('is null when everything is graded', () => {
    expect(neededForTarget([{ weight: 60, score: 80 }, { weight: 40, score: 90 }], 90)).toBeNull()
  })
})

describe('coursePoints', () => {
  it('prefers a final grade entered by hand', () => {
    expect(coursePoints({ gradePoints: 4.5 }, [{ weight: 100, score: 60 }], 5)).toEqual({ points: 4.5, letter: 'B+', source: 'set' })
  })

  it('otherwise works it out from the scores', () => {
    expect(coursePoints({}, [{ weight: 100, score: 91 }], 4)).toEqual({ points: 4, letter: 'A', source: 'scores' })
    expect(coursePoints({}, [{ weight: 100, score: 91 }], 5)).toEqual({ points: 4.75, letter: 'A', source: 'scores' })
  })

  it('is null without a grade', () => {
    expect(coursePoints({}, [{ weight: 50 }], 4)).toBeNull()
  })
})

describe('gpa', () => {
  it('weights grade points by credits', () => {
    expect(gpa([{ credits: 3, points: 4 }, { credits: 4, points: 3 }, { credits: 2, points: 3.5 }])).toEqual({ gpa: 3.44, credits: 9, courses: 3 })
  })

  it('skips courses without credits or a grade', () => {
    expect(gpa([{ credits: 3, points: 4 }, { points: 1 }, { credits: 3, points: null }, { credits: 0, points: 2 }])).toEqual({
      gpa: 4,
      credits: 3,
      courses: 1,
    })
    expect(gpa([]).gpa).toBeNull()
  })
})

describe('parseScore', () => {
  it('reads percentages and marks', () => {
    expect(parseScore('85')).toBe(85)
    expect(parseScore(' 92.5 % ')).toBe(92.5)
    expect(parseScore('18/20')).toBe(90)
    expect(parseScore('7 / 8')).toBe(87.5)
    expect(parseScore('8,5/10')).toBe(85)
  })

  it('returns undefined for blank or unknown input', () => {
    expect(parseScore('')).toBeUndefined()
    expect(parseScore('abc')).toBeUndefined()
    expect(parseScore('5/0')).toBeUndefined()
  })
})

describe('convertPoints', () => {
  it('keeps the letter when switching scales', () => {
    expect(convertPoints(4, 4, 5)).toBe(4.75) // A
    expect(convertPoints(3.5, 4, 5)).toBe(4.5) // B+
    expect(convertPoints(0, 4, 5)).toBe(1) // F
    expect(convertPoints(5, 5, 4)).toBe(4) // A+ -> A
    expect(convertPoints(4.75, 5, 4)).toBe(4) // A
    expect(convertPoints(1, 5, 4)).toBe(0) // F
    expect(convertPoints(convertPoints(3, 4, 5), 5, 4)).toBe(3) // B there and back
    expect(convertPoints(3.7, 4, 4)).toBe(3.7)
  })
})
