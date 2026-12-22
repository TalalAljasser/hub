import { describe, expect, it } from 'vitest'
import { hourWords, isWetHour, rainLine, rainMessage, rainReminders, rainSpell, type RainHour } from './rain'

/** A day of hours with the given chance/mm for some of them (others dry). */
function day(date: string, wet: Record<number, [number, number, number?]> = {}): RainHour[] {
  return Array.from({ length: 24 }, (_, h) => {
    const [prob, mm, code] = wet[h] ?? [5, 0, 3]
    return { time: `${date}T${String(h).padStart(2, '0')}:00`, prob, mm, code: code ?? (mm > 0 ? 61 : 3) }
  })
}

describe('isWetHour', () => {
  it('needs a good chance and some rain', () => {
    expect(isWetHour({ prob: 70, mm: 0.4, code: 61 })).toBe(true)
    expect(isWetHour({ prob: 30, mm: 2, code: 61 })).toBe(false)
    expect(isWetHour({ prob: 80, mm: 0, code: 3 })).toBe(false)
  })
  it('trusts a rain weather code when the amount rounds to nothing', () => {
    expect(isWetHour({ prob: 60, mm: 0, code: 80 })).toBe(true)
    expect(isWetHour({ prob: 60, mm: 0, code: 51 })).toBe(true)
  })
})

describe('rainSpell', () => {
  it('is null on a dry day', () => {
    expect(rainSpell(day('2026-12-09'), '2026-12-09')).toBeNull()
  })

  it('finds when the rain starts and stops', () => {
    const hours = day('2026-12-09', { 15: [60, 0.5], 16: [80, 1.2], 17: [55, 0.3] })
    expect(rainSpell(hours, '2026-12-09')).toEqual({ start: 15, end: 18, chance: 80, mm: 2, allDay: false })
  })

  it('ignores rain overnight and on other days', () => {
    const hours = [...day('2026-12-09', { 2: [90, 3], 23: [90, 3] }), ...day('2026-12-10', { 9: [90, 3] })]
    expect(rainSpell(hours, '2026-12-09')).toBeNull()
    expect(rainSpell(hours, '2026-12-10')?.start).toBe(9)
  })

  it('can start looking later in the day', () => {
    const hours = day('2026-12-09', { 8: [70, 1], 18: [70, 1] })
    expect(rainSpell(hours, '2026-12-09')?.start).toBe(8)
    expect(rainSpell(hours, '2026-12-09', 12)?.start).toBe(18)
    expect(rainSpell(hours, '2026-12-09', 19)).toBeNull()
  })

  it('calls a mostly wet day all day', () => {
    const wet: Record<number, [number, number]> = {}
    for (let h = 7; h < 22; h++) if (h !== 12 && h !== 13) wet[h] = [75, 0.6]
    const s = rainSpell(day('2026-12-09', wet), '2026-12-09')
    expect(s?.allDay).toBe(true)
  })

  it('runs to midnight when it rains until the end of the window', () => {
    const s = rainSpell(day('2026-12-09', { 21: [70, 1] }), '2026-12-09', 7, 24)
    expect(s?.end).toBe(22)
    const late = rainSpell(day('2026-12-09', { 23: [70, 1] }), '2026-12-09', 7, 24)
    expect(late?.end).toBe(24)
  })
})

describe('words', () => {
  it('says hours the friendly way', () => {
    expect(hourWords(15)).toBe('3pm')
    expect(hourWords(9)).toBe('9am')
    expect(hourWords(12)).toBe('midday')
    expect(hourWords(0)).toBe('midnight')
    expect(hourWords(24)).toBe('midnight')
  })

  it('writes the notification', () => {
    const msg = rainMessage({ start: 15, end: 18, chance: 80, mm: 2, allDay: false })
    expect(msg.title).toBe('Rain from 3pm — take an umbrella')
    expect(msg.body).toBe('80% chance, about 2 mm, dry again by 6pm.')
    expect(rainMessage({ start: 7, end: 22, chance: 90, mm: 12.4, allDay: true }).title).toMatch(/all day/)
  })

  it('changes once the rain has started', () => {
    const s = { start: 15, end: 18, chance: 80, mm: 2, allDay: false }
    expect(rainLine(s, 10)).toBe('Rain from 3pm. Take an umbrella.')
    expect(rainLine(s, 16)).toBe('Rain now, easing by 6pm.')
  })
})

describe('rainReminders', () => {
  const hours = [...day('2026-12-09', { 15: [70, 1] }), ...day('2026-12-10'), ...day('2026-12-11', { 10: [70, 1] })]

  it('reminds in the morning on rainy days only', () => {
    const now = new Date(2026, 11, 9, 6, 0)
    const list = rainReminders(hours, now, '07:30', 3)
    expect(list.map((r) => r.tag)).toEqual(['rain:2026-12-09', 'rain:2026-12-11'])
    expect(new Date(list[0].at).getHours()).toBe(7)
    expect(list[0].title).toBe('Rain from 3pm — take an umbrella')
  })

  it('skips a morning that has already passed', () => {
    const now = new Date(2026, 11, 9, 8, 0)
    expect(rainReminders(hours, now, '07:30', 3).map((r) => r.tag)).toEqual(['rain:2026-12-11'])
  })

  it('ignores a bad time', () => {
    expect(rainReminders(hours, new Date(2026, 11, 9, 6), '')).toEqual([])
  })
})

describe('one late wet hour', () => {
  it('is not rain all day', () => {
    expect(rainSpell(day('2026-12-09', { 21: [80, 1] }), '2026-12-09', 20)?.allDay).toBe(false)
  })
})
