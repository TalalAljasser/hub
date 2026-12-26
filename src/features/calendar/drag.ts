import { DAY_MIN, SNAP, snap } from './time'

/**
 * Turning a pointer position in the week grid into a time. Positions are counted in
 * "range minutes": minutes from midnight at the start of the first column, so column 2
 * at 09:00 is 2 * 1440 + 540.
 */

export interface Geom {
  /** The grid body's left and top edges on screen (top moves as it scrolls). */
  left: number
  top: number
  colWidth: number
  cols: number
  /** Pixels per minute */
  pxPerMin: number
  /** Columns run right to left (Arabic): the first day is at the right edge. */
  rtl?: boolean
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Still where it was pressed (within 5px, the grid not scrolled): not a move. */
export function held(press: { x0: number; y0: number; scroll0: number }, x: number, y: number, scroll: number): boolean {
  return scroll === press.scroll0 && Math.hypot(x - press.x0, y - press.y0) <= 5
}

/** The column under x (kept inside the grid). */
export function colAt(g: Geom, x: number): number {
  const along = g.rtl ? g.left + g.cols * g.colWidth - x : x - g.left
  return clamp(Math.floor(along / g.colWidth), 0, g.cols - 1)
}

/** Range minutes under the pointer (not snapped). */
export function absAt(g: Geom, x: number, y: number): number {
  return colAt(g, x) * DAY_MIN + clamp((y - g.top) / g.pxPerMin, 0, DAY_MIN)
}

/**
 * Where a dragged block starts: the point you grabbed (`grab` minutes after its start)
 * stays under the pointer, snapped to 15 minutes. It may start before the first column
 * (an event from the day before), but not after the last.
 */
export function dropStart(g: Geom, x: number, y: number, grab: number): number {
  return Math.min(snap(absAt(g, x, y) - grab), g.cols * DAY_MIN - SNAP)
}

/** Where a block ends when its bottom edge is dragged: at least 15 minutes, at most a week. */
export function dropEnd(g: Geom, x: number, y: number, startAbs: number): number {
  return clamp(snap(absAt(g, x, y)), startAbs + SNAP, startAbs + 7 * DAY_MIN)
}

/** A tap on an empty slot: the half hour it's in. */
export function tapSlot(g: Geom, x: number, y: number): { col: number; min: number } {
  const min = clamp((y - g.top) / g.pxPerMin, 0, DAY_MIN)
  return { col: colAt(g, x), min: Math.min(Math.floor(min / 30) * 30, DAY_MIN - 30) }
}
