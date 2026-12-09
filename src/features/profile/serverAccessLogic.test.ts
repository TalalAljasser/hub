import { describe, expect, it } from 'vitest'
import { OWNER_ONLY_MESSAGE, cachedAccess, classifyServerError, isForgottenDevice, isOwnerOnlyError, serverErrorMessage, worthKeeping } from './serverAccessLogic'

/** Like push.ts's ApiError: an Error with the HTTP status. */
function apiError(status: number, message: string) {
  return Object.assign(new Error(message), { status })
}

describe('classifyServerError', () => {
  it('spots a refused registration (not the owner)', () => {
    expect(classifyServerError(apiError(401, 'Sign in to sync on this device first.'))).toBe('owner-only')
    expect(classifyServerError(apiError(403, 'Forbidden'))).toBe('unknown')
    // 401s passed on from other services say nothing about access to the server.
    expect(classifyServerError(apiError(401, 'Whoop token rejected'))).toBe('unknown')
    expect(classifyServerError(apiError(401, 'Gmail sign-in failed (400 invalid_grant)'))).toBe('unknown')
    expect(isForgottenDevice(401, 'Whoop token rejected')).toBe(false)
    expect(isForgottenDevice(401, 'Unknown device')).toBe(true)
    expect(isForgottenDevice(500, 'Unknown device')).toBe(false)
  })

  it('retries when the server forgot this device', () => {
    expect(classifyServerError(apiError(401, 'Unknown device'))).toBe('stale-device')
    expect(classifyServerError(apiError(401, 'Not signed in'))).toBe('stale-device')
  })

  it('reads the app’s own messages', () => {
    expect(classifyServerError(new Error('Sign in to sync first (Settings → Sync).'))).toBe('signed-out')
    expect(classifyServerError(new Error('Couldn’t reach the reminder server. Check your connection.'))).toBe('offline')
    expect(classifyServerError(new Error('The Hub server isn’t set up in this version.'))).toBe('not-configured')
    expect(classifyServerError(apiError(500, 'Error'))).toBe('unknown')
    expect(classifyServerError(undefined)).toBe('unknown')
  })
})

describe('serverErrorMessage', () => {
  it('swaps the raw refusal for the calm message', () => {
    expect(isOwnerOnlyError(apiError(401, 'Sign in to sync on this device first.'))).toBe(true)
    expect(serverErrorMessage(apiError(401, 'Sign in to sync on this device first.'))).toBe(OWNER_ONLY_MESSAGE)
    expect(serverErrorMessage(new Error('Whoop is busy'))).toBe('Whoop is busy')
    expect(serverErrorMessage('nope', 'Fallback')).toBe('Fallback')
  })
})

describe('cachedAccess', () => {
  const now = 1_000_000_000
  it('keeps results for the same account for a while', () => {
    expect(cachedAccess({ user: 'a', access: 'owner-only', at: now - 60_000 }, 'a', now)).toBe('owner-only')
    expect(cachedAccess({ user: 'a', access: 'ok', at: now - 11 * 3_600_000 }, 'a', now)).toBe('ok')
  })

  it('forgets other accounts, old results and passing states', () => {
    expect(cachedAccess({ user: 'a', access: 'ok', at: now }, 'b', now)).toBeNull()
    expect(cachedAccess({ user: 'a', access: 'owner-only', at: now - 7 * 3_600_000 }, 'a', now)).toBeNull()
    expect(cachedAccess({ user: 'a', access: 'offline', at: now }, 'a', now)).toBeNull()
    expect(cachedAccess(null, 'a', now)).toBeNull()
    expect(worthKeeping('offline')).toBe(false)
    expect(worthKeeping('ok')).toBe(true)
  })
})
