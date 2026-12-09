/**
 * Placing blocks in the week grid: events at the same time sit side by side, and
 * all-day events that cover several days become bars in rows.
 */

export interface Span {
  id: string
  /** Minutes since midnight */
  start: number
  end: number
}

export interface Placed {
  /** Column within its group of overlapping events, from 0 */
  col: number
  /** How many columns that group needs */
  cols: number
}

/**
 * Side-by-side columns for overlapping timed events. Each group of events that overlap
 * (directly or through each other) shares a column count; an event takes the first
 * column that's free when it starts. `minLength` is the shortest an event is drawn, so
 * two 5-minute events a minute apart don't draw on top of each other.
 */
export function layoutColumns(items: Span[], minLength = 20): Map<string, Placed> {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start) || a.id.localeCompare(b.id))
  const out = new Map<string, Placed>()
  let group: { id: string; col: number }[] = []
  let colEnds: number[] = []
  let groupEnd = -Infinity
  const flush = () => {
    for (const g of group) out.set(g.id, { col: g.col, cols: colEnds.length })
    group = []
    colEnds = []
    groupEnd = -Infinity
  }
  for (const it of sorted) {
    const end = Math.max(it.end, it.start + minLength)
    if (it.start >= groupEnd) flush()
    let col = colEnds.findIndex((e) => e <= it.start)
    if (col === -1) {
      col = colEnds.length
      colEnds.push(end)
    } else colEnds[col] = end
    group.push({ id: it.id, col })
    groupEnd = Math.max(groupEnd, end)
  }
  flush()
  return out
}

export interface Bar {
  id: string
  /** First and last column it covers (inclusive) */
  from: number
  to: number
}

/** Rows for all-day bars: each bar goes in the first row where it fits. Returns row per id. */
export function layoutRows(bars: Bar[]): Map<string, number> {
  const sorted = [...bars].sort((a, b) => a.from - b.from || b.to - b.from - (a.to - a.from) || a.id.localeCompare(b.id))
  const rowEnds: number[] = []
  const out = new Map<string, number>()
  for (const b of sorted) {
    let row = rowEnds.findIndex((end) => end < b.from)
    if (row === -1) {
      row = rowEnds.length
      rowEnds.push(b.to)
    } else rowEnds[row] = b.to
    out.set(b.id, row)
  }
  return out
}
