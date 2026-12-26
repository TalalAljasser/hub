import { describe, expect, it } from 'vitest'
import { fromStored, mondayOf, parseReview, reviewId, shiftWeek, toStored, weekDays, weekLabel, weekToReview } from './review'

describe('weeks', () => {
  it('finds the Monday of any day', () => {
    expect(mondayOf(new Date(2026, 11, 9))).toBe('2026-12-07')
    expect(mondayOf(new Date(2026, 11, 7))).toBe('2026-12-07')
    expect(mondayOf(new Date(2026, 11, 13))).toBe('2026-12-07')
  })
  it('reviews this week from Friday, last week before then', () => {
    expect(weekToReview(new Date(2026, 11, 9))).toBe('2026-11-30')
    expect(weekToReview(new Date(2026, 11, 11))).toBe('2026-12-07')
    expect(weekToReview(new Date(2026, 11, 13))).toBe('2026-12-07')
    expect(weekToReview(new Date(2026, 11, 14))).toBe('2026-12-07')
  })
  it('names and moves weeks', () => {
    expect(reviewId('2026-12-07')).toBe('#rv-2026-12-07')
    expect(weekDays('2026-11-30')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])
    expect(weekLabel('2026-11-30')).toBe('30 Nov – 6 Dec 2026')
    expect(weekLabel('2026-12-07')).toBe('7 – 13 Dec 2026')
    expect(shiftWeek('2026-12-07', -1)).toBe('2026-11-30')
  })
})

describe('parseReview', () => {
  it('cleans and caps each part', () => {
    const r = parseReview({ summary: ' A good\nweek. ', wins: ['1. Ran twice', '', 'Read'], patterns: ['- Late nights'], focus: ['a', 'b', 'c', 'd'] })
    expect(r).toEqual({ summary: 'A good week.', wins: ['Ran twice', 'Read'], patterns: ['Late nights'], focus: ['a', 'b', 'c'] })
  })
  it('keeps numbers a line starts with', () => {
    const r = parseReview({ wins: ['3 workouts this week', '- 100% of prayers on time', '• 2. Read 20 pages', '-5 kg since June'] })
    expect(r.wins).toEqual(['3 workouts this week', '100% of prayers on time', 'Read 20 pages', '-5 kg since June'])
  })
  it('copes with nonsense', () => {
    expect(parseReview(null)).toEqual({ summary: '', wins: [], patterns: [], focus: [] })
  })
})

describe('stored reviews', () => {
  it('round-trips through the Review fields', () => {
    const draft = { summary: 'Busy but good.', wins: ['Ran twice', 'Read a book'], patterns: ['Less sleep midweek'], focus: ['Sleep by 11', 'Plan Monday', 'Call home'] }
    const stored = toStored(draft)
    expect(stored).toEqual({ text: 'Busy but good.\n• Less sleep midweek', wins: 'Ran twice\nRead a book', next: 'Sleep by 11\nPlan Monday\nCall home' })
    expect(fromStored(stored)).toEqual(draft)
  })
  it('reads reviews written by hand', () => {
    expect(fromStored({ text: 'Just notes' })).toEqual({ summary: 'Just notes', wins: [], patterns: [], focus: [] })
  })
})
