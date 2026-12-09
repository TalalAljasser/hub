import { describe, expect, it } from 'vitest'
import type { CalEvent } from '../../types'
import { dayItems, occurrences, segmentOn, segmentsOn } from './expand'

const ev = (p: Partial<CalEvent>): CalEvent => ({ id: p.title ?? 'e', title: 'Thing', date: '2026-12-09', color: 'teal', createdAt: 0, updatedAt: 0, ...p })

describe('occurrences', () => {
  it('expands repeats inside the range only', () => {
    const weekly = ev({ title: 'Class', date: '2026-11-02', start: '10:00', end: '11:00', repeat: 'weekly' }) // Mondays
    const occ = occurrences([weekly], '2026-12-06', '2026-12-19')
    expect(occ.map((o) => o.date)).toEqual(['2026-12-07', '2026-12-14'])
  })

  it('finds an overnight repeat that started the day before the range', () => {
    const shift = ev({ title: 'Night shift', date: '2026-12-01', start: '22:00', end: '06:00', endDate: '2026-12-02', repeat: 'daily' })
    const occ = occurrences([shift], '2026-12-10', '2026-12-10')
    expect(occ.map((o) => o.date)).toEqual(['2026-12-09', '2026-12-10'])
  })

  it('keeps a trip that started before the range', () => {
    const trip = ev({ title: 'Trip', date: '2026-12-05', endDate: '2026-12-12' })
    expect(occurrences([trip], '2026-12-09', '2026-12-09')).toHaveLength(1)
    expect(occurrences([trip], '2026-12-13', '2026-12-20')).toHaveLength(0)
  })
})

describe('segments', () => {
  it('splits an evening running past midnight over two days', () => {
    const party = ev({ title: 'Party', date: '2026-12-12', start: '19:00', end: '01:00', endDate: '2026-12-13' })
    const [occ] = occurrences([party], '2026-12-12', '2026-12-13')
    expect(segmentOn(occ, '2026-12-12')).toMatchObject({ start: 1140, end: 1440, fromPrev: false, toNext: true })
    expect(segmentOn(occ, '2026-12-13')).toMatchObject({ start: 0, end: 60, fromPrev: true, toNext: false })
    expect(segmentOn(occ, '2026-12-14')).toBeNull()
  })

  it("doesn't show an event ending at midnight on the next day", () => {
    const late = ev({ title: 'Late', date: '2026-12-12', start: '23:00', end: '00:00', endDate: '2026-12-13' })
    expect(dayItems([late], '2026-12-12')).toHaveLength(1)
    expect(dayItems([late], '2026-12-13')).toHaveLength(0)
  })

  it('shows a multi-day all-day event on every day it covers', () => {
    const trip = ev({ title: 'Trip', date: '2026-12-20', endDate: '2026-12-22' })
    for (const d of ['2026-12-20', '2026-12-21', '2026-12-22']) expect(dayItems([trip], d)).toHaveLength(1)
    expect(dayItems([trip], '2026-12-23')).toHaveLength(0)
    expect(dayItems([trip], '2026-12-21')[0]).toMatchObject({ allDay: true, fromPrev: true, toNext: true })
  })

  it('sorts all-day first, then by time', () => {
    const items = [ev({ title: 'B', start: '12:00', end: '13:00' }), ev({ title: 'A', start: '09:00', end: '10:00' }), ev({ title: 'Holiday' })]
    const occ = occurrences(items, '2026-12-09', '2026-12-09')
    expect(segmentsOn(occ, '2026-12-09').map((s) => s.occ.ev.title)).toEqual(['Holiday', 'A', 'B'])
  })
})
