import { describe, expect, it } from 'vitest'
import { COOLDOWN_MS, MAX_TRIES, afterWrongPin, checkPin, hashPin, lockMessage, newSalt, readLockWait } from './lock'

describe('PIN hashing', () => {
  it('accepts the right PIN and nothing else', async () => {
    const salt = newSalt()
    const cfg = { enabled: true, autoLockMinutes: 1, salt, pinHash: await hashPin('2580', salt), pinLength: 4 }
    expect(await checkPin('2580', cfg)).toBe(true)
    expect(await checkPin('2581', cfg)).toBe(false)
    expect(await checkPin('2580', { enabled: true, autoLockMinutes: 1 })).toBe(false)
  })
})

describe('wrong PINs', () => {
  const now = 1_000_000

  it('counts down the tries, then waits', () => {
    let w = { tries: 0, until: 0 }
    for (let i = 1; i < MAX_TRIES; i++) {
      w = afterWrongPin(w, now)
      expect(w).toEqual({ tries: i, until: 0 })
    }
    expect(lockMessage(w, now)).toBe('Wrong PIN. One more try before a short wait.')
    w = afterWrongPin(w, now)
    expect(w).toEqual({ tries: 0, until: now + COOLDOWN_MS })
    expect(lockMessage(w, now + 1000)).toBe('Too many tries. Try again in 29s.')
    expect(lockMessage(w, now + COOLDOWN_MS)).toBe('')
  })

  it('says how many tries are left', () => {
    expect(lockMessage({ tries: 1, until: 0 }, now)).toBe(`Wrong PIN. ${MAX_TRIES - 1} tries left.`)
    expect(lockMessage({ tries: 0, until: 0 }, now)).toBe('')
  })

  it('never trusts a saved wait longer than one cooldown', () => {
    expect(readLockWait({ tries: 2, until: now + 10 * COOLDOWN_MS }, now)).toEqual({ tries: 2, until: now + COOLDOWN_MS })
    expect(readLockWait({ tries: 99, until: now - 5 }, now)).toEqual({ tries: MAX_TRIES - 1, until: 0 })
    expect(readLockWait('nonsense', now)).toEqual({ tries: 0, until: 0 })
    expect(readLockWait(null, now)).toEqual({ tries: 0, until: 0 })
  })
})
