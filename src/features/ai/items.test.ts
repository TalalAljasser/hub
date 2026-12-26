import { describe, expect, it } from 'vitest'
import { addedWords, cleanDate, cleanPriority, cleanTime, draftsReady, eventDraft, parseDump, parseReceipt, parseSnap, readAmount, taskDraft, type Draft } from './items'

const today = '2026-12-09'

describe('cleaning values', () => {
  it('keeps real dates in range only', () => {
    expect(cleanDate('2026-12-11', today)).toBe('2026-12-11')
    expect(cleanDate('2026-02-30', today)).toBe('')
    expect(cleanDate('11/12/2026', today)).toBe('')
    expect(cleanDate('2031-01-01', today)).toBe('')
    expect(cleanDate('2026-12-10', today, 400, 0)).toBe('')
  })
  it('keeps 24-hour times only', () => {
    expect(cleanTime('17:00')).toBe('17:00')
    expect(cleanTime('5pm')).toBe('')
    expect(cleanTime(null)).toBe('')
  })
  it('clamps priority', () => {
    expect(cleanPriority(5)).toBe(3)
    expect(cleanPriority(-1)).toBe(0)
    expect(cleanPriority('high')).toBe(0)
    expect(cleanPriority(2.4)).toBe(2)
  })
})

describe('taskDraft and eventDraft', () => {
  it('a time without a day means today', () => {
    expect(taskDraft({ title: 'Call the bank', due: null, dueTime: '15:00' }, today)).toMatchObject({ due: today, dueTime: '15:00' })
  })
  it('drops things with no title', () => {
    expect(taskDraft({ title: '   ' }, today)).toBeNull()
    expect(eventDraft({ title: '' }, today)).toBeNull()
  })
  it('turns an event without a usable date into a task', () => {
    expect(eventDraft({ title: 'Dinner with Sam', date: 'soon', location: 'Town' }, today)).toMatchObject({ kind: 'task', title: 'Dinner with Sam', notes: 'Town' })
  })
  it('drops an end time before the start', () => {
    expect(eventDraft({ title: 'Dentist', date: '2026-12-15', start: '15:00', end: '14:00' }, today)).toMatchObject({ kind: 'event', start: '15:00', end: '' })
  })
})

describe('parseDump', () => {
  it('turns a brain dump answer into drafts of every kind', () => {
    const out = parseDump(
      {
        tasks: [{ title: 'Finish essay', due: '2026-12-11', dueTime: '17:00', priority: 3, list: 'Uni', notes: null }],
        events: [{ title: 'Dentist', date: '2026-12-15', start: '15:00', end: null, location: null, notes: null }],
        ideas: [{ text: 'Podcast about cooking' }, { text: '' }],
        emails: [
          { to: null, toName: 'Sam', subject: 'Trip', notes: 'Ask about the trip dates' },
          { to: 'pat@example.com', toName: 'Pat', subject: null, notes: 'Say thanks' },
          { to: null, toName: null, subject: null, notes: '' },
        ],
      },
      today,
    )
    expect(out.map((d) => d.kind)).toEqual(['task', 'event', 'idea', 'email', 'email'])
    expect(out[0]).toMatchObject({ title: 'Finish essay', due: '2026-12-11', dueTime: '17:00', priority: 3, list: 'Uni', on: true })
    expect(out[3]).toMatchObject({ to: '', notes: 'To Sam: Ask about the trip dates' })
    expect(out[4]).toMatchObject({ to: 'pat@example.com', notes: 'Say thanks' })
    expect(new Set(out.map((d) => d.key)).size).toBe(out.length)
  })
  it('copes with an empty or broken answer', () => {
    expect(parseDump(null, today)).toEqual([])
    expect(parseDump({ tasks: 'nope', events: [null] }, today)).toEqual([])
  })
})

describe('parseSnap', () => {
  it('reads events (weekly when a timetable) and tasks, and passes on the note', () => {
    const { items, note } = parseSnap(
      {
        events: [{ title: 'Yoga', date: '2026-12-14', start: '18:00', end: '19:00', location: 'Hall', notes: null, repeatWeekly: true }],
        tasks: [{ title: 'Return the form', due: '2026-12-12', dueTime: null, notes: null }],
        note: null,
      },
      today,
    )
    expect(items[0]).toMatchObject({ kind: 'event', weekly: true, location: 'Hall' })
    expect(items[1]).toMatchObject({ kind: 'task', priority: 0, due: '2026-12-12' })
    expect(note).toBe('')
  })
})

describe('receipts', () => {
  const opts = { categories: ['Groceries', 'Eating out', 'Other'], currency: 'GBP', today, fallbackCategory: 'Other' }
  it('cleans up a read receipt', () => {
    expect(parseReceipt({ isReceipt: true, amount: 12.4, currency: 'eur', merchant: '  Corner   Café ', date: '2026-12-08', category: 'eating out' }, opts)).toEqual({
      isReceipt: true,
      amount: '12.4',
      currency: 'EUR',
      merchant: 'Corner Café',
      date: '2026-12-08',
      category: 'Eating out',
    })
  })
  it('falls back safely', () => {
    expect(parseReceipt({ isReceipt: false, amount: -3, currency: 'pounds', merchant: null, date: '2026-12-25', category: 'Cars' }, opts)).toEqual({
      isReceipt: false,
      amount: '',
      currency: 'GBP',
      merchant: '',
      date: today,
      category: 'Other',
    })
  })
  it('reads typed amounts', () => {
    expect(readAmount('1,234.50')).toBe(1234.5)
    expect(readAmount('0')).toBeNull()
    expect(readAmount('abc')).toBeNull()
    expect(readAmount('-5')).toBeNull()
  })
  it.each(['12+5', '12.50 + 3', '3x4.50', '10k'])('refuses "%s"', (s) => {
    expect(readAmount(s)).toBeNull()
  })
  it('reads a decimal comma and Arabic digits', () => {
    expect(readAmount('12,40')).toBe(12.4)
    expect(readAmount('1.234,50')).toBe(1234.5)
    expect(readAmount('١٢٫٥٠')).toBe(12.5)
  })
})

describe('draftsReady', () => {
  const task = (over: Partial<Draft> = {}) => ({ key: 'a', kind: 'task', on: true, title: 'x', due: '', dueTime: '', priority: 0, list: '', notes: '', ...over }) as Draft
  it('needs something ticked, and every ticked thing filled in', () => {
    expect(draftsReady([])).toBe(false)
    expect(draftsReady([task({ on: false })])).toBe(false)
    expect(draftsReady([task()])).toBe(true)
    expect(draftsReady([task(), task({ key: 'b', title: ' ' } as Partial<Draft>)])).toBe(false)
    expect(draftsReady([task(), task({ key: 'b', title: ' ', on: false } as Partial<Draft>)])).toBe(true)
  })
})

describe('addedWords', () => {
  it('lists what was added', () => {
    expect(addedWords({ task: 3, event: 1, idea: 1 })).toBe('3 tasks, 1 event and an idea')
    expect(addedWords({ email: 2 })).toBe('2 email drafts')
    expect(addedWords({})).toBe('nothing')
  })
})

describe('evenings past midnight', () => {
  it('keeps the end time', () => {
    expect(eventDraft({ title: 'Wedding', date: '2026-12-15', start: '19:00', end: '01:00' }, today)).toMatchObject({ start: '19:00', end: '01:00' })
  })
})
