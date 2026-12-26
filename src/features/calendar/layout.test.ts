import { describe, expect, it } from 'vitest'
import { hexToColor } from './colors'
import { absAt, dropEnd, dropStart, held, tapSlot, type Geom } from './drag'
import { layoutColumns, layoutRows } from './layout'

describe('layoutColumns', () => {
  it('puts overlapping events side by side and lone ones full width', () => {
    const out = layoutColumns([
      { id: 'a', start: 540, end: 600 },
      { id: 'b', start: 570, end: 630 },
      { id: 'c', start: 600, end: 660 },
      { id: 'd', start: 720, end: 780 },
    ])
    expect(out.get('a')).toEqual({ col: 0, cols: 2 })
    expect(out.get('b')).toEqual({ col: 1, cols: 2 })
    // c starts when a ends, so it reuses a's column.
    expect(out.get('c')).toEqual({ col: 0, cols: 2 })
    expect(out.get('d')).toEqual({ col: 0, cols: 1 })
  })

  it('gives very short events room so they don’t overlap on screen', () => {
    const out = layoutColumns([
      { id: 'a', start: 600, end: 605 },
      { id: 'b', start: 610, end: 615 },
    ])
    expect(out.get('a')!.cols).toBe(2)
  })
})

describe('layoutRows', () => {
  it('stacks all-day bars that share days', () => {
    const rows = layoutRows([
      { id: 'trip', from: 0, to: 3 },
      { id: 'holiday', from: 2, to: 2 },
      { id: 'later', from: 4, to: 6 },
    ])
    expect(rows.get('trip')).toBe(0)
    expect(rows.get('holiday')).toBe(1)
    expect(rows.get('later')).toBe(0)
  })
})

describe('dragging in the grid', () => {
  // 7 columns of 100px, starting at x=50; 1px per minute; grid top at y=0.
  const g: Geom = { left: 50, top: 0, colWidth: 100, cols: 7, pxPerMin: 1 }

  it('reads the column and minute under the pointer', () => {
    expect(absAt(g, 260, 600)).toBe(2 * 1440 + 600)
    expect(absAt(g, 0, -50)).toBe(0)
    expect(absAt(g, 9999, 5000)).toBe(6 * 1440 + 1440)
  })

  it('keeps the grabbed point under the pointer and snaps to 15 minutes', () => {
    // Grabbed 20 minutes into the event; dropped at Wednesday 14:07.
    expect(dropStart(g, 360, 14 * 60 + 7, 20)).toBe(3 * 1440 + 13 * 60 + 45)
    // Can't start after the last column.
    expect(dropStart(g, 9999, 1440, 0)).toBe(7 * 1440 - 15)
  })

  it('counts a press that hasn’t moved as no drag', () => {
    const press = { x0: 100, y0: 200, scroll0: 40 }
    expect(held(press, 100, 200, 40)).toBe(true)
    expect(held(press, 103, 204, 40)).toBe(true)
    expect(held(press, 100, 212, 40)).toBe(false)
    // The grid scrolled under a still pointer: that does move the block.
    expect(held(press, 100, 200, 88)).toBe(false)
  })

  it('resizes to at least 15 minutes', () => {
    expect(dropEnd(g, 60, 10 * 60 + 40, 600)).toBe(10 * 60 + 45)
    expect(dropEnd(g, 60, 500, 600)).toBe(615)
    // Dragging the bottom edge into the next day ends it after midnight.
    expect(dropEnd(g, 160, 60, 1200)).toBe(1440 + 60)
  })

  it('opens a new event on the half hour that was tapped', () => {
    expect(tapSlot(g, 160, 9 * 60 + 50)).toEqual({ col: 1, min: 9 * 60 + 30 })
    expect(tapSlot(g, 760, 5000)).toEqual({ col: 6, min: 23 * 60 + 30 })
  })
})

describe('Google colours', () => {
  it('maps any colour to the nearest of Hub’s', () => {
    expect(hexToColor('#d50000')).toBe('rose')
    expect(hexToColor('#f4511e')).toBe('amber')
    expect(hexToColor('#f6bf26')).toBe('amber')
    expect(hexToColor('#0b8043')).toBe('lime')
    expect(hexToColor('#33b679')).toBe('teal')
    expect(hexToColor('#039be5')).toBe('sky')
    expect(hexToColor('#8e24aa')).toBe('violet')
    expect(hexToColor('#616161')).toBe('slate')
    expect(hexToColor('not a colour')).toBe('sky')
  })
})
