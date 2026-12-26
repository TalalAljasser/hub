import { describe, expect, it } from 'vitest'
import { swipeTaken } from './hooks'

describe('swiping the calendar', () => {
  // Stand-ins for elements: what closest() finds, and whether the swiped area holds it.
  const target = (hit: object | null) => ({ closest: () => hit }) as unknown as EventTarget
  const root = (inside: boolean) => ({ contains: () => inside }) as unknown as Element

  it('leaves a swipe to the row or sheet it starts on, when that is inside the calendar', () => {
    expect(swipeTaken(target({}), root(true))).toBe(true)
    // The page itself sits in a dialog: that one isn't inside.
    expect(swipeTaken(target({}), root(false))).toBe(false)
    expect(swipeTaken(target(null), root(true))).toBe(false)
  })
})
