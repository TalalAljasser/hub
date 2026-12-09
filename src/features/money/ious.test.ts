import { describe, expect, it } from 'vitest'
import type { IOU } from '../../types'
import { ME, balances, splitBill, splitEvenly, totals } from './ious'

describe('splitEvenly', () => {
  it('adds up exactly, giving leftover pennies to the first people', () => {
    expect(splitEvenly(10, 3, 'GBP')).toEqual([3.34, 3.33, 3.33])
    expect(splitEvenly(100, 4, 'GBP')).toEqual([25, 25, 25, 25])
    expect(splitEvenly(0.05, 3, 'GBP')).toEqual([0.02, 0.02, 0.01])
    const parts = splitEvenly(123.45, 7, 'EUR')
    expect(Math.round(parts.reduce((a, b) => a + b, 0) * 100)).toBe(12345)
  })

  it('uses each currency’s smallest unit', () => {
    expect(splitEvenly(10, 3, 'KWD')).toEqual([3.334, 3.333, 3.333])
    expect(splitEvenly(1000, 3, 'JPY')).toEqual([334, 333, 333])
  })

  it('handles nobody', () => {
    expect(splitEvenly(10, 0, 'GBP')).toEqual([])
  })
})

describe('splitBill', () => {
  it('when you paid, everyone else owes you their share', () => {
    const r = splitBill({ total: 60, currency: 'GBP', others: ['Sara', ' Omar '], includeMe: true, paidBy: ME })
    expect(r.myShare).toBe(20)
    expect(r.ious).toEqual([
      { person: 'Sara', amount: 20, direction: 'theyOwe' },
      { person: 'Omar', amount: 20, direction: 'theyOwe' },
    ])
  })

  it('when someone else paid, you owe them your share', () => {
    const r = splitBill({ total: 50, currency: 'GBP', others: ['Sara', 'Omar'], includeMe: true, paidBy: 'Sara' })
    expect(r.myShare).toBe(16.67)
    expect(r.ious).toEqual([{ person: 'Sara', amount: 16.67, direction: 'iOwe' }])
  })

  it('paying for others without a share yourself', () => {
    const r = splitBill({ total: 30, currency: 'GBP', others: ['Sara', 'Omar'], includeMe: false, paidBy: ME })
    expect(r.myShare).toBe(0)
    expect(r.ious.map((i) => i.amount)).toEqual([15, 15])
  })
})

let n = 0
function iou(person: string, amount: number, direction: IOU['direction'], extra: Partial<IOU> = {}): IOU {
  n++
  return { id: `i${n}`, person, amount, currency: 'GBP', direction, date: `2026-12-0${(n % 9) + 1}`, settled: 0, createdAt: n, updatedAt: n, ...extra }
}

describe('balances and totals', () => {
  it('nets each person’s IOUs per currency, ignoring settled ones', () => {
    const list = balances([
      iou('Sara', 20, 'theyOwe'),
      iou('sara ', 5, 'iOwe'),
      iou('Sara', 100, 'theyOwe', { settled: 1 }),
      iou('Omar', 12.5, 'iOwe'),
      iou('Omar', 40, 'theyOwe', { currency: 'SAR' }),
    ])
    const sara = list.find((b) => b.key === 'sara')!
    expect(sara.nets).toEqual([{ currency: 'GBP', net: 15 }])
    expect(sara.items).toHaveLength(2)
    const omar = list.find((b) => b.key === 'omar')!
    expect(omar.nets).toEqual([
      { currency: 'SAR', net: 40 },
      { currency: 'GBP', net: -12.5 },
    ])
    expect(totals(list, 'GBP')).toEqual({ owedToMe: 15, iOwe: 12.5 })
    expect(totals(list, 'SAR')).toEqual({ owedToMe: 40, iOwe: 0 })
  })
})
