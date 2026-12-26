import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory); Dexie Cloud's sign-out is stood in for below.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { db } from '../../db'
import { signOut, untilSignedOut } from './signOut'

const stored = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
})

afterAll(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

type User = { isLoggedIn: boolean; userId: string }

/** Behaves like Dexie Cloud's currentUser: tells a new listener the value, then every change. */
function watched(value: User) {
  const listeners = new Set<(u: User) => void>()
  return {
    value,
    subscribe(next: (u: User) => void) {
      listeners.add(next)
      next(this.value)
      return { unsubscribe: () => void listeners.delete(next) }
    },
    set(u: User) {
      this.value = u
      for (const l of [...listeners]) l(u)
    },
    listeners,
  }
}

const IN = { isLoggedIn: true, userId: 'a' }
const OUT = { isLoggedIn: false, userId: 'unauthorized' }
const never = new Promise<never>(() => {})

describe('untilSignedOut', () => {
  it('finishes once the device is signed out, though the download after it never comes', async () => {
    const user = watched(IN)
    await untilSignedOut(() => {
      setTimeout(() => user.set(OUT))
      return never
    }, user)
    expect(user.listeners.size).toBe(0)
  })

  it('fails when the sign-out is cancelled', async () => {
    const user = watched(IN)
    await expect(untilSignedOut(() => Promise.reject(new Error('User cancelled logout')), user)).rejects.toThrow('cancelled')
    expect(user.listeners.size).toBe(0)
  })
})

describe('signOut', () => {
  const lock = { key: 'lock', value: { enabled: true } }
  const user = watched(IN)

  beforeEach(async () => {
    await db.kv.clear()
    await db.kv.put(lock)
    stored.set('hub-health-link', 'https://example.com/health/secret')
    user.value = IN
  })

  it('keeps the app lock and forgets the health link, offline too', async () => {
    db.cloud = {
      currentUser: user,
      logout: async () => {
        await db.kv.clear()
        user.set(OUT)
        await never
      },
    } as unknown as typeof db.cloud
    await signOut()
    expect(await db.kv.get('lock')).toEqual(lock)
    expect(stored.has('hub-health-link')).toBe(false)
  })

  it('clears nothing when cancelled', async () => {
    db.cloud = { currentUser: user, logout: () => Promise.reject(new Error('User cancelled logout due to unsynced changes')) } as unknown as typeof db.cloud
    await expect(signOut()).rejects.toThrow('cancelled')
    expect(await db.kv.get('lock')).toEqual(lock)
    expect(stored.has('hub-health-link')).toBe(true)
  })
})
