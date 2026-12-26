import { describe, expect, it } from 'vitest'
import { parseCommand, routeFor } from './commands'
import { IDLE_KEYS, handleKey, isTypingTarget, type KeyInput } from './shortcuts'

const ai = { ai: true }
const noAi = { ai: false }

describe('parseCommand', () => {
  it('offers Ask for a question ending in the Arabic question mark', () => {
    expect(parseCommand('ماذا عندي هذا الأسبوع؟', ai)).toEqual([{ kind: 'ask', question: 'ماذا عندي هذا الأسبوع؟' }])
  })

  it('reads new task, event and idea', () => {
    expect(parseCommand('new task essay due fri 5pm', noAi)).toEqual([{ kind: 'task', text: 'essay due fri 5pm' }])
    expect(parseCommand('Add event lunch with Sam tomorrow 1pm', noAi)).toEqual([{ kind: 'event', text: 'lunch with Sam tomorrow 1pm' }])
    expect(parseCommand('idea: podcast about maps', noAi)).toEqual([{ kind: 'idea', text: 'podcast about maps' }])
  })

  it('starts focus, 25 minutes unless told otherwise', () => {
    expect(parseCommand('start focus', noAi)).toEqual([{ kind: 'focus', minutes: 25 }])
    expect(parseCommand('focus 50 min', noAi)).toEqual([{ kind: 'focus', minutes: 50 }])
    expect(parseCommand('start a study session for 45 minutes', noAi)).toEqual([{ kind: 'focus', minutes: 45 }])
    expect(parseCommand('focus 999', noAi)).toEqual([{ kind: 'focus', minutes: 180 }])
  })

  it('logs money only with an amount', () => {
    expect(parseCommand('log coffee 3.50', noAi)).toEqual([{ kind: 'money', text: 'coffee 3.50' }])
    expect(parseCommand('log my thoughts', noAi)).toEqual([])
  })

  it('goes to a section by any of its names', () => {
    expect(parseCommand('go to money', noAi)).toEqual([{ kind: 'go', route: 'money' }])
    expect(parseCommand('open the calendar', noAi)).toEqual([{ kind: 'go', route: 'calendar' }])
    expect(parseCommand('go to nowhere', noAi)).toEqual([])
    expect(routeFor('Inbox')).toBe('mail')
  })

  it('only offers AI commands when AI is set up', () => {
    expect(parseCommand('ask what is due this week', ai)).toEqual([{ kind: 'ask', question: 'what is due this week' }])
    expect(parseCommand('ask what is due this week', noAi)).toEqual([])
    expect(parseCommand('when is my next exam?', ai)).toEqual([{ kind: 'ask', question: 'when is my next exam?' }])
    expect(parseCommand('plan my day', ai)).toEqual([{ kind: 'sheet', sheet: 'plan-day' }])
    expect(parseCommand('plan my day', noAi)).toEqual([])
  })

  it('opens sheets', () => {
    expect(parseCommand('shortcuts', noAi)).toEqual([{ kind: 'sheet', sheet: 'shortcuts' }])
    expect(parseCommand('countdowns', noAi)).toEqual([{ kind: 'sheet', sheet: 'countdowns' }])
    expect(parseCommand('start my morning routine', noAi)).toEqual([{ kind: 'sheet', sheet: 'routines' }])
  })

  it('leaves plain searches alone', () => {
    expect(parseCommand('dentist', ai)).toEqual([])
    expect(parseCommand('', ai)).toEqual([])
  })
})

describe('handleKey', () => {
  const k = (key: string, extra: Partial<KeyInput> = {}): KeyInput => ({ key, meta: false, ctrl: false, alt: false, typing: false, time: 1000, ...extra })

  it('toggles search with ⌘K even while typing', () => {
    expect(handleKey(IDLE_KEYS, k('k', { meta: true, typing: true }), noAi).action).toEqual({ kind: 'toggle-search' })
    expect(handleKey(IDLE_KEYS, k('K', { ctrl: true }), noAi).action).toEqual({ kind: 'toggle-search' })
  })

  it('never takes single keys while typing or with modifiers', () => {
    expect(handleKey(IDLE_KEYS, k('n', { typing: true }), noAi).action).toBeUndefined()
    expect(handleKey(IDLE_KEYS, k('n', { meta: true }), noAi).action).toBeUndefined()
  })

  it('runs single-key shortcuts', () => {
    expect(handleKey(IDLE_KEYS, k('n'), noAi).action).toEqual({ kind: 'new-task' })
    expect(handleKey(IDLE_KEYS, k('e'), noAi).action).toEqual({ kind: 'new-event' })
    expect(handleKey(IDLE_KEYS, k('/'), noAi).action).toEqual({ kind: 'search' })
    expect(handleKey(IDLE_KEYS, k('?'), noAi).action).toEqual({ kind: 'shortcuts' })
    expect(handleKey(IDLE_KEYS, k('a'), noAi).action).toBeUndefined()
    expect(handleKey(IDLE_KEYS, k('a'), ai).action).toEqual({ kind: 'ask' })
  })

  it('goes places with g then a letter, if quick enough', () => {
    const g = handleKey(IDLE_KEYS, k('g'), noAi)
    expect(g.action).toBeUndefined()
    expect(handleKey(g.state, k('m', { time: 1800 }), noAi).action).toEqual({ kind: 'go', route: 'money' })
    expect(handleKey(g.state, k('e', { time: 1800 }), noAi).action).toEqual({ kind: 'go', route: 'mail' })
    expect(handleKey(g.state, k('m', { time: 4000 }), noAi).action).toBeUndefined()
    expect(handleKey(g.state, k('z', { time: 1500 }), noAi)).toEqual({ state: IDLE_KEYS, action: undefined })
  })
})

describe('isTypingTarget', () => {
  it('knows text boxes from buttons', () => {
    expect(isTypingTarget({ tagName: 'INPUT', type: 'text' })).toBe(true)
    expect(isTypingTarget({ tagName: 'INPUT' })).toBe(true)
    expect(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' })).toBe(false)
    expect(isTypingTarget({ tagName: 'TEXTAREA' })).toBe(true)
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true)
    expect(isTypingTarget({ tagName: 'BUTTON' })).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
})
