import { describe, expect, it } from 'vitest'
import type { Dhikr } from '../../types'
import {
  BUILT_IN_ADHKAR,
  DEFAULT_TASBIH,
  adhkarFor,
  bump,
  countsFor,
  defaultPeriod,
  tasbihReset,
  tasbihTap,
  type TasbihState,
} from './adhkar'

const own = (over: Partial<Dhikr>): Dhikr => ({
  id: 'd',
  text: 'استغفر الله',
  count: 100,
  when: 'any',
  order: 0,
  createdAt: 0,
  updatedAt: 0,
  ...over,
})

describe('adhkar lists', () => {
  it('has unique ids', () => {
    expect(new Set(BUILT_IN_ADHKAR.map((d) => d.id)).size).toBe(BUILT_IN_ADHKAR.length)
  })

  it('has 12 morning and 13 evening built-ins', () => {
    expect(adhkarFor('morning')).toHaveLength(12)
    expect(adhkarFor('evening')).toHaveLength(13)
  })

  it('keeps the period-only adhkar to their period', () => {
    const morning = adhkarFor('morning').map((d) => d.key)
    const evening = adhkarFor('evening').map((d) => d.key)
    expect(morning).toContain('b:asbahna')
    expect(morning).not.toContain('b:amsayna')
    expect(morning).not.toContain('b:kalimat')
    expect(evening).toContain('b:amsayna')
    expect(evening).toContain('b:kalimat')
    expect(evening).not.toContain('b:asbahna')
  })

  it('adds the user’s own adhkar after the built-ins, by order', () => {
    const list = adhkarFor('evening', [
      own({ id: 'b', order: 2 }),
      own({ id: 'a', order: 1 }),
      own({ id: 'm', when: 'morning' }),
      own({ id: 'e', when: 'evening', order: 3 }),
    ])
    expect(list.slice(-3).map((d) => d.key)).toEqual(['u:a', 'u:b', 'u:e'])
  })

  it('counts each surah three times and subhanallah wa bihamdih 100 times', () => {
    const by = Object.fromEntries(BUILT_IN_ADHKAR.map((d) => [d.id, d.count]))
    expect([by.ikhlas, by.falaq, by.nas]).toEqual([3, 3, 3])
    expect(by['subhan-bihamdih']).toBe(100)
    expect(by.hasbi).toBe(7)
    expect(by.tahlil).toBe(10)
  })
})

describe('defaultPeriod', () => {
  it('uses Asr when known', () => {
    const asr = new Date(2026, 11, 7, 14, 50)
    expect(defaultPeriod(new Date(2026, 11, 7, 14, 49), asr)).toBe('morning')
    expect(defaultPeriod(new Date(2026, 11, 7, 14, 51), asr)).toBe('evening')
  })

  it('falls back to 3 pm', () => {
    expect(defaultPeriod(new Date(2026, 11, 7, 6, 0))).toBe('morning')
    expect(defaultPeriod(new Date(2026, 11, 7, 15, 0))).toBe('evening')
  })
})

describe('adhkar progress', () => {
  it('counts up to the target and stops', () => {
    let p = bump(undefined, '2026-12-07', 'morning:b:ikhlas', 3)
    p = bump(p, '2026-12-07', 'morning:b:ikhlas', 3)
    p = bump(p, '2026-12-07', 'morning:b:ikhlas', 3)
    p = bump(p, '2026-12-07', 'morning:b:ikhlas', 3)
    expect(p.counts['morning:b:ikhlas']).toBe(3)
  })

  it('starts afresh each day', () => {
    const yesterday = { date: '2026-12-06', counts: { 'morning:b:kursi': 1 } }
    expect(countsFor(yesterday, '2026-12-07')).toEqual({})
    expect(bump(yesterday, '2026-12-07', 'morning:b:ikhlas', 3)).toEqual({
      date: '2026-12-07',
      counts: { 'morning:b:ikhlas': 1 },
    })
  })
})

describe('tasbihTap', () => {
  it('counts freely', () => {
    expect(tasbihTap({ ...DEFAULT_TASBIH, free: 41 }).state.free).toBe(42)
  })

  it('keeps the free count apart from the sequence', () => {
    const s: TasbihState = { mode: 'sequence', free: 500, count: 3, step: 1, rounds: 2 }
    expect(tasbihTap(s).state).toMatchObject({ free: 500, count: 4, step: 1 })
    expect(tasbihReset(s)).toEqual({ mode: 'sequence', free: 500, count: 0, step: 0, rounds: 0 })
    expect(tasbihReset({ ...s, mode: 'free' })).toMatchObject({ free: 0, count: 3, step: 1 })
  })

  it('moves through 33 / 33 / 34 automatically', () => {
    let s: TasbihState = { ...DEFAULT_TASBIH, mode: 'sequence' }
    let moves = 0
    for (let i = 0; i < 33; i++) {
      const r = tasbihTap(s)
      s = r.state
      if (r.advanced) moves++
    }
    expect(s).toMatchObject({ step: 1, count: 0, rounds: 0 })
    expect(moves).toBe(1)
    for (let i = 0; i < 33; i++) s = tasbihTap(s).state
    expect(s).toMatchObject({ step: 2, count: 0 })
    for (let i = 0; i < 33; i++) s = tasbihTap(s).state
    expect(s).toMatchObject({ step: 2, count: 33 })
    s = tasbihTap(s).state
    expect(s).toMatchObject({ step: 0, count: 0, rounds: 1 })
  })
})
