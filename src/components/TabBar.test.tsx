import { describe, expect, it } from 'vitest'
import { GRID_COLUMNS, PHONE_MAX, nextTabIndex, perRow, pillSpans, planTabs, selectedPill } from './tabLayout'

// The repo has no DOM test setup (no jsdom or Testing Library), so these cover the
// maths TabBar is built on: what fits before More, pill widths, and arrow keys.

const rows = (spans: number[]) => {
  const out: number[][] = []
  let row: number[] = []
  let used = 0
  for (const s of spans) {
    row.push(s)
    used += s
    if (used === GRID_COLUMNS) {
      out.push(row)
      row = []
      used = 0
    }
  }
  if (row.length) out.push(row)
  return out
}

describe('planTabs', () => {
  it('shows every tab on bigger screens, with no More', () => {
    expect(planTabs(10, false)).toEqual({ shown: 10, more: false, spans: [] })
    expect(planTabs(4, false)).toEqual({ shown: 4, more: false, spans: [] })
  })

  it('shows up to six tabs on a phone without More', () => {
    for (let n = 1; n <= PHONE_MAX; n++) {
      const plan = planTabs(n, true)
      expect(plan.shown).toBe(n)
      expect(plan.more).toBe(false)
      expect(plan.spans).toHaveLength(n)
    }
  })

  it('puts the rest behind More past six tabs on a phone, keeping six pills in all', () => {
    // Faith has 8, Life up to 10, Tasks 7 plus each list.
    for (const n of [7, 8, 10, 15]) {
      const plan = planTabs(n, true)
      expect(plan.more).toBe(true)
      expect(plan.shown).toBe(PHONE_MAX - 1)
      expect(plan.spans).toHaveLength(PHONE_MAX)
    }
  })

  it('never shows more than two rows on a phone', () => {
    for (let n = 1; n <= 20; n++) expect(rows(planTabs(n, true).spans).length).toBeLessThanOrEqual(2)
  })

  it('handles no tabs', () => {
    expect(planTabs(0, true)).toEqual({ shown: 0, more: false, spans: [] })
  })
})

describe('pillSpans', () => {
  it('fills every row edge to edge', () => {
    for (let n = 1; n <= 12; n++) {
      for (const row of rows(pillSpans(n))) expect(row.reduce((a, b) => a + b, 0)).toBe(GRID_COLUMNS)
    }
  })

  it('keeps pills in a row the same width', () => {
    for (let n = 1; n <= 12; n++) {
      for (const row of rows(pillSpans(n))) expect(new Set(row).size).toBe(1)
    }
  })

  it('puts up to four in one row, then rows of three', () => {
    expect(rows(pillSpans(4))).toEqual([[3, 3, 3, 3]])
    expect(rows(pillSpans(5))).toEqual([
      [4, 4, 4],
      [6, 6],
    ])
    expect(rows(pillSpans(6))).toEqual([
      [4, 4, 4],
      [4, 4, 4],
    ])
  })

  it('uses whole grid columns only', () => {
    for (let n = 1; n <= 16; n++) for (const s of pillSpans(n)) expect(Number.isInteger(s)).toBe(true)
    expect(perRow(0)).toBe(1)
  })
})

describe('selectedPill', () => {
  const plan = planTabs(8, true)

  it('marks the open tab when it is in the bar', () => {
    expect(selectedPill(2, plan)).toBe(2)
  })

  it('marks More when the open tab is behind it', () => {
    expect(selectedPill(5, plan)).toBe(plan.shown)
    expect(selectedPill(7, plan)).toBe(plan.shown)
  })

  it('falls back to the first pill when no tab is open', () => {
    expect(selectedPill(-1, plan)).toBe(0)
  })

  it('never points at More on bigger screens', () => {
    expect(selectedPill(7, planTabs(8, false))).toBe(7)
  })
})

describe('nextTabIndex', () => {
  it('moves with the arrows and wraps around', () => {
    expect(nextTabIndex(0, 'ArrowRight', 4)).toBe(1)
    expect(nextTabIndex(3, 'ArrowRight', 4)).toBe(0)
    expect(nextTabIndex(0, 'ArrowLeft', 4)).toBe(3)
    expect(nextTabIndex(2, 'ArrowLeft', 4)).toBe(1)
  })

  it('jumps to the ends with Home and End', () => {
    expect(nextTabIndex(2, 'Home', 5)).toBe(0)
    expect(nextTabIndex(2, 'End', 5)).toBe(4)
  })

  it('swaps the arrows in right-to-left layouts', () => {
    expect(nextTabIndex(0, 'ArrowLeft', 4, true)).toBe(1)
    expect(nextTabIndex(0, 'ArrowRight', 4, true)).toBe(3)
    expect(nextTabIndex(1, 'Home', 4, true)).toBe(0)
  })

  it('leaves other keys alone', () => {
    expect(nextTabIndex(0, 'ArrowDown', 4)).toBeNull()
    expect(nextTabIndex(0, 'Enter', 4)).toBeNull()
    expect(nextTabIndex(0, 'ArrowRight', 0)).toBeNull()
  })
})
