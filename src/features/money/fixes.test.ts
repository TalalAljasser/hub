import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../db'
import type { Expense, IOU, SavingsGoal, Subscription } from '../../types'
import { advanceRenewal, editedRenewDay } from './calc'
import { decodeStatement, dropPreamble, guessMapping, idsIn, matchTyped, oldStatementText, parseCsv, parseTyped, readGeneric, type ImportRow } from './csv'
import { balances, totalsIn } from './ious'
import { parseQuickAdd } from './parse'
import { monthReport } from './report'
import { matchesSubscription } from './safe'
import { depositTo } from './savingsStore'
import { latestExpense } from './store'

const undos: (() => Promise<void>)[] = []
vi.mock('../../components/Toast', () => ({ toast: (_: string, o: { undo: () => Promise<void> }) => undos.push(o.undo), removeWithUndo: vi.fn() }))

const opts = { categories: ['Food', 'Other'], fallbackCurrency: 'GBP' }
const read = (csv: string) => {
  const rows = dropPreamble(parseCsv(csv))
  return readGeneric(rows, guessMapping(rows), opts).rows
}

function exp(id: string, date: string, extra: Partial<Expense> = {}): Expense {
  return { id, amount: 3, currency: 'GBP', category: 'Food', date, source: 'manual', createdAt: 1, updatedAt: 1, ...extra }
}

describe('statement import', () => {
  it('finds the delimiter below a title line, with or without a comma in it', () => {
    for (const title of ['Kontoauszug Dezember', 'Konto, Dezember']) {
      const rows = read(`${title}\n\nDatum;Beschreibung;Betrag\n01.12.2026;Rewe;-12,50\n02.12.2026;Aldi;-3,00\n`)
      expect(rows.map((r) => [r.date, r.amount, r.description])).toEqual([['2026-12-01', 12.5, 'Rewe'], ['2026-12-02', 3, 'Aldi']])
    }
  })

  it('takes a picked date order only when the dates read either way', () => {
    const rows = parseCsv('Date,Description,Amount\n12/01/2026,a,-1\n12/10/2026,b,-1\n')
    const map = { ...guessMapping(rows), dateOrder: 'mdy' as const }
    expect(readGeneric(rows, map, opts).rows.map((r) => r.date)).toEqual(['2026-12-01', '2026-12-10'])
    const clear = parseCsv('Date,Description,Amount\n31/01/2026,a,-1\n')
    expect(readGeneric(clear, map, opts).rows[0].date).toBe('2026-01-31')
  })

  it('reads CR as money in without flipping the other rows', () => {
    const rows = read('Date,Description,Amount\n2026-12-01,Shop,120.00\n2026-12-02,Payment,500.00CR\n2026-12-03,Fee,2.00 DR\n')
    expect(rows.map((r) => r.amount)).toEqual([120, -500, 2])
  })

  it('matches both taps when an earlier row could take the later one', () => {
    const rows = ['2026-12-09', '2026-12-11'].map((date, i) => ({ id: `r${i}`, date, amount: 3, currency: 'GBP', description: 'x', category: 'Food' }) as ImportRow)
    const taps = ['2026-12-07', '2026-12-09'].map((d, i) => exp(`pay-${i}`, d, { source: 'import' }))
    expect([...matchTyped(rows, taps)]).toEqual(['r0', 'r1'])
  })

  it('reads old Windows files', () => {
    expect(decodeStatement(new Uint8Array([0xa3, 0x32]).buffer, false)).toBe('£2')
    expect(decodeStatement(new Uint8Array([0xe3, 0xc8, 0xe1, 0xdb]).buffer, false)).toBe('مبلغ')
    expect(decodeStatement(new TextEncoder().encode('£مبلغ').buffer as ArrayBuffer, false)).toBe('£مبلغ')
  })

  it('reads one accent as an accent when the app is in Arabic too', () => {
    expect(decodeStatement(new Uint8Array([0x43, 0x41, 0x46, 0xc9]).buffer, true)).toBe('CAFÉ')
    expect(decodeStatement(new Uint8Array([0xe3, 0xc8]).buffer, true)).toBe('مب')
  })

  it('finds rows imported when the file was read the old way', () => {
    const bytes = new Uint8Array([...'Date,Description,Amount\n2026-12-01,Caf#,-4.00\n2026-12-02,Bus,-2.00\n'].map((c) => (c === '#' ? 0xe9 : c.charCodeAt(0)))).buffer
    const rows = read(decodeStatement(bytes, false))
    const old = read(oldStatementText(bytes)!)
    expect(rows[0].description).toBe('Café')
    expect(rows[0].id).not.toBe(old[0].id)
    expect([...idsIn(rows, old, new Set([old[0].id]))]).toEqual([rows[0].id])
    expect([...idsIn(rows, [], new Set([rows[1].id]))]).toEqual([rows[1].id])
    expect(oldStatementText(new TextEncoder().encode('Café').buffer as ArrayBuffer)).toBeNull()
  })
})

describe('parseTyped', () => {
  it('rejects what it would half understand', () => {
    for (const bad of ['10k', '12+5', '2x3', '12-5', '', 'abc']) expect(parseTyped(bad)).toBeNaN()
  })

  it('keeps the usual ways of writing an amount', () => {
    const good: [string, number][] = [['1.250,50', 1250.5], ['1,250', 1250], ['£5', 5], ['-£5', -5], ['40 sar', 40], ['ر.س 50', 50], ['٥٠', 50], ['.5', 0.5], ['1 000 €', 1000], ['12.50-', -12.5], ['5000 ريال', 5000], ['٥٠ درهم', 50], ['20 riyals', 20], ['Dhs 20', 20], ['QR 20', 20], ['Rs. 20', 20]]
    for (const [text, n] of good) expect(parseTyped(text)).toBe(n)
  })
})

describe('other money fixes', () => {
  beforeEach(async () => {
    undos.length = 0
    await db.savingsGoals.clear()
    await db.expenses.clear()
  })

  it('undoes one deposit, keeping later changes and deletions', async () => {
    const goal: SavingsGoal = { id: 'g', name: 'Laptop', target: 100, saved: 0, currency: 'GBP', color: 'teal', archived: 0, createdAt: 1, updatedAt: 1 }
    await db.savingsGoals.put(goal)
    await depositTo('g', 10, '2026-12-01')
    await depositTo('g', 20, '2026-12-01')
    await db.savingsGoals.update('g', { name: 'Phone' })
    await undos[0]()
    expect(await db.savingsGoals.get('g')).toMatchObject({ name: 'Phone', saved: 20, deposits: [{ date: '2026-12-01', amount: 20 }] })
    await db.savingsGoals.delete('g')
    await undos[1]()
    expect(await db.savingsGoals.get('g')).toBeUndefined()
  })

  it('takes the last added payment of the newest day', async () => {
    await db.expenses.bulkAdd([exp('pay-z', '2026-12-10', { createdAt: 1 }), exp('aaa', '2026-12-10', { createdAt: 2 }), exp('old', '2026-12-09', { createdAt: 9 })])
    expect((await latestExpense())?.id).toBe('aaa')
  })

  it('renews from the new date after switching from weekly', () => {
    const was = { cycle: 'weekly' as const, next: '2026-12-12', renewDay: 28 }
    const day = editedRenewDay(was, { cycle: 'monthly', next: '2026-12-12' }, false)
    expect(advanceRenewal('2026-12-12', 'monthly', '2026-12-13', day)).toBe('2027-01-12')
  })

  it('matches a subscription name as a whole word', () => {
    const subs = (name: string) => [{ name, active: 1 }] as Subscription[]
    expect(matchesSubscription({ note: 'TJ Maxx' }, subs('Max'))).toBe(false)
    expect(matchesSubscription({ note: 'Gymshark' }, subs('Gym'))).toBe(false)
    expect(matchesSubscription({ note: 'DISNEY+ monthly' }, subs('Disney+'))).toBe(true)
    expect(matchesSubscription({ note: 'اشتراك النادي' }, subs('نادي'))).toBe(true)
  })

  it('keeps the name Ron in the note', () => {
    expect(parseQuickAdd('lunch with Ron 20', [])).toMatchObject({ note: 'lunch with Ron', currency: undefined })
    expect(parseQuickAdd('lunch 20 RON', [])?.currency).toBe('RON')
  })

  it('says which subscriptions are in other currencies', () => {
    const sub = { id: 's', name: 'S', amount: 5, currency: 'SAR', cycle: 'monthly', next: '2026-12-20', remindDays: 1, active: 1, createdAt: 1, updatedAt: 1 } as Subscription
    const r = monthReport({ month: '2026-12', expenses: [], subscriptions: [sub], budgets: {}, currency: 'GBP' })
    expect(r.subscriptions).toMatchObject({ active: 0, otherCount: 1 })
  })

  it('converts IOUs in other currencies, counting those with no rate', () => {
    const iou = (person: string, currency: string): IOU => ({ id: person, person, amount: 100, currency, direction: 'theyOwe', date: '2026-12-01', settled: 0, createdAt: 1, updatedAt: 1 })
    const list = balances([iou('a', 'USD'), iou('b', 'JPY')])
    const rates = { base: 'SAR', rates: { USD: 0.25 }, date: '2026-12-01', fetchedAt: 1 }
    expect(totalsIn(list, 'SAR', rates)).toEqual({ owedToMe: 400, iOwe: 0, leftOutOwedToMe: 1, leftOutIOwe: 0 })
  })
})
