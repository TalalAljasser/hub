import { describe, expect, it } from 'vitest'
import { ASK_TRIED, MAX_HUB_HINTS, NO_FACTS, exploreItems, exploreProgress, hubHints, loggedProgress, type HelpFacts } from './hints'

const facts = (patch: Partial<HelpFacts> = {}): HelpFacts => ({ ...NO_FACTS, ...patch })
const SERVER = { ask: true, calendar: true }
const NO_SERVER = { ask: false, calendar: false }

describe('exploreItems', () => {
  it('lists six things to try, none done for someone new', () => {
    const items = exploreItems(facts(), {}, SERVER)
    expect(items.map((i) => i.id)).toEqual(['task', 'event', 'budget', 'ask', 'habit', 'calendar'])
    expect(items.every((i) => !i.done)).toBe(true)
    expect(exploreProgress(items)).toEqual({ done: 0, total: 6 })
  })

  it('ticks each one once the thing exists', () => {
    const items = exploreItems(facts({ tasks: 3, events: 1, budget: true, habits: 2, calendar: true }), { [ASK_TRIED]: true }, SERVER)
    expect(items.every((i) => i.done)).toBe(true)
    expect(exploreProgress(items)).toEqual({ done: 6, total: 6 })
  })

  it('swaps Ask and calendars for the journal and birthdays without the Hub server', () => {
    const items = exploreItems(facts({ journal: 1 }), {}, NO_SERVER)
    expect(items.map((i) => i.id)).toEqual(['task', 'event', 'budget', 'journal', 'habit', 'person'])
    expect(items.find((i) => i.id === 'journal')?.done).toBe(true)
    expect(items.find((i) => i.id === 'person')?.done).toBe(false)
  })
})

describe('hubHints', () => {
  const someone = (f: HelpFacts, prefs: Record<string, boolean> = {}, scope = SERVER) => hubHints(f, prefs, exploreItems(f, prefs, scope))

  it('never shows more than two at once', () => {
    expect(MAX_HUB_HINTS).toBe(2)
    expect(someone(facts())).toEqual(['explore', 'goals'])
  })

  it('moves on to the next tip when one is closed', () => {
    expect(someone(facts(), { explore: true })).toEqual(['goals', 'countdowns'])
    expect(someone(facts(), { explore: true, goals: true })).toEqual(['countdowns', 'safe-to-spend'])
    expect(someone(facts(), { explore: true, goals: true, countdowns: true, 'safe-to-spend': true })).toEqual([])
  })

  it('leaves out the budget tip while the checklist (which asks for a budget) shows', () => {
    expect(someone(facts(), { goals: true, countdowns: true })).toEqual(['explore'])
  })

  it('drops tips once the thing exists', () => {
    const f = facts({ goals: 1, countdowns: 2, budget: true })
    expect(someone(f, { explore: true })).toEqual([])
  })

  it('hides the checklist once everything on it is done', () => {
    const f = facts({ tasks: 1, events: 1, budget: true, habits: 1, calendar: true })
    expect(someone(f, { [ASK_TRIED]: true })).toEqual(['goals', 'countdowns'])
  })
})

describe('loggedProgress', () => {
  it('says how many of the days needed are logged, capped at the target', () => {
    expect(loggedProgress(3, 10)).toEqual({ logged: 3, needed: 10, ratio: 0.3 })
    expect(loggedProgress(14, 10)).toEqual({ logged: 10, needed: 10, ratio: 1 })
    expect(loggedProgress(-1, 10)).toEqual({ logged: 0, needed: 10, ratio: 0 })
  })
})
