/**
 * The maths behind TabBar (components/TabBar.tsx): how many tabs fit on a phone
 * before More, how wide each pill is, and where the arrow keys go. Kept apart from
 * the component so it can be tested without a browser.
 */

/** On a narrow phone, at most this many pills show in the bar (More counts as one). */
export const PHONE_MAX = 6

/** On a phone the bar is a grid this many columns wide, and each pill spans part of it. */
export const GRID_COLUMNS = 12

export interface TabPlan {
  /** How many tabs show in the bar, counted from the first. The rest are behind More. */
  shown: number
  /** Whether the bar ends with a More pill. */
  more: boolean
  /** On a phone, how many grid columns each pill spans (More included). Empty on bigger screens. */
  spans: number[]
}

/**
 * Which tabs show and how they're laid out. On bigger screens every tab shows and the
 * row wraps. On a narrow phone up to PHONE_MAX show in balanced rows; past that, the
 * first few show and a More pill holds the rest, so the bar never gets too tall.
 */
export function planTabs(count: number, narrow: boolean, max = PHONE_MAX): TabPlan {
  const n = Math.max(0, count)
  if (!narrow) return { shown: n, more: false, spans: [] }
  const more = n > max
  const shown = more ? Math.max(1, max - 1) : n
  return { shown, more, spans: pillSpans(shown + (more ? 1 : 0)) }
}

/** Pills in each row: up to four fit in one row, then rows of three (or four for longer bars). */
export function perRow(cells: number): number {
  if (cells <= 4) return Math.max(1, cells)
  return cells <= 6 ? 3 : 4
}

/**
 * How many of the 12 grid columns each pill spans, so every row is filled edge to
 * edge: full rows share the width evenly, and so does a shorter last row.
 */
export function pillSpans(cells: number): number[] {
  if (cells <= 0) return []
  const cols = perRow(cells)
  const last = cells % cols || cols
  return Array.from({ length: cells }, (_, i) => GRID_COLUMNS / (i >= cells - last ? last : cols))
}

/**
 * Where focus moves from tab `i` (of `count`) for a key press, or null for keys the
 * bar leaves alone. Arrows wrap around; Home and End go to the ends. In right-to-left
 * layouts the left arrow moves forward, because the tabs run the other way.
 */
export function nextTabIndex(i: number, key: string, count: number, rtl = false): number | null {
  if (count <= 0) return null
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight'
  const back = rtl ? 'ArrowRight' : 'ArrowLeft'
  if (key === forward) return (i + 1) % count
  if (key === back) return (i - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

/**
 * The index of the pill that's marked as selected: the open tab's own pill, More when
 * the open tab is behind it, or the first pill when no tab matches. This pill is also
 * the one the Tab key lands on.
 */
export function selectedPill(index: number, plan: TabPlan): number {
  if (index < 0) return 0
  if (plan.more && index >= plan.shown) return plan.shown
  return index
}
