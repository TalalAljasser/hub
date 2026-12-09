import { useEffect, useState } from 'react'
import { SYNC_URL, db } from '../../db'
import { PUSH_URL, serverApi } from '../../lib/push'
import { cachedAccess, classifyServerError, worthKeeping, type AccessCache, type ServerAccess } from './serverAccessLogic'

/**
 * Can this device use the Hub server right now? Anyone signed in to sync can; this says
 * when it's signed out, offline or not set up. Checked once (by asking the server for this
 * account's devices, which registers this device if needed) and remembered on the device
 * for a few hours, per sync account.
 *
 * Outside React: `await checkServerAccess()` or `knownServerAccess()` (no network).
 */

export type { ServerAccess } from './serverAccessLogic'
export { serverErrorMessage } from './serverAccessLogic'

const CACHE_KEY = 'hub-server-access'

function readCache(): AccessCache | null {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as AccessCache | null
  } catch {
    return null
  }
}

function writeCache(c: AccessCache | null) {
  try {
    if (c) localStorage.setItem(CACHE_KEY, JSON.stringify(c))
    else localStorage.removeItem(CACHE_KEY)
  } catch {
    /* private mode */
  }
}

function currentUser(): { id: string; signedIn: boolean } {
  if (!SYNC_URL) return { id: '', signedIn: false }
  const u = db.cloud.currentUser.value
  return { id: u?.userId ?? '', signedIn: !!u?.isLoggedIn }
}

// Read when first needed, not when this file loads: lib/push imports this module too, so
// PUSH_URL may not be set up yet at that point.
const configured = () => !!(PUSH_URL && SYNC_URL)
let state: ServerAccess | undefined
const listeners = new Set<(s: ServerAccess) => void>()
let inflight: Promise<ServerAccess> | null = null

function current(): ServerAccess {
  state ??= configured() ? 'unknown' : 'not-configured'
  return state
}

function set(next: ServerAccess, user?: string): ServerAccess {
  if (user && worthKeeping(next)) writeCache({ user, access: next, at: Date.now() })
  if (next !== current()) {
    state = next
    for (const l of listeners) l(next)
  }
  return next
}

/** The last known answer, without asking the server. */
export function knownServerAccess(): ServerAccess {
  if (!configured()) return 'not-configured'
  const { id, signedIn } = currentUser()
  if (!signedIn) return 'signed-out'
  return cachedAccess(readCache(), id, Date.now()) ?? current()
}

async function probe(user: string): Promise<ServerAccess> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await serverApi('/devices')
      return set('ok', user)
    } catch (e) {
      const c = classifyServerError(e)
      // The server forgot this device; the next call registers it again.
      if (c === 'stale-device') continue
      return set(c, user)
    }
  }
  return set('unknown')
}

/** Asks the server when the saved answer is missing or old (or `force`). */
export function checkServerAccess(force = false): Promise<ServerAccess> {
  if (!configured()) return Promise.resolve(set('not-configured'))
  const { id, signedIn } = currentUser()
  if (!signedIn) return Promise.resolve(set('signed-out'))
  const saved = force ? null : cachedAccess(readCache(), id, Date.now())
  if (saved) return Promise.resolve(set(saved))
  if (!navigator.onLine) return Promise.resolve(set('offline'))
  inflight ??= probe(id).finally(() => {
    inflight = null
  })
  return inflight
}

/**
 * Call when a server call failed. Nothing to remember any more (no account is refused);
 * kept for the callers that still report errors here.
 */
export function noteServerError(e: unknown): void {
  void e
}

/** Forget the saved answer (e.g. after signing out or in as someone else). */
export function resetServerAccess(): void {
  writeCache(null)
  set(configured() ? 'unknown' : 'not-configured')
}

/** The current answer; checks the server once when needed and follows sign-in changes. */
export function useServerAccess(): ServerAccess {
  const [access, setAccess] = useState<ServerAccess>(knownServerAccess)
  useEffect(() => {
    listeners.add(setAccess)
    const check = () => void checkServerAccess().then(setAccess)
    check()
    const sub = SYNC_URL ? db.cloud.currentUser.subscribe(() => check()) : null
    addEventListener('online', check)
    addEventListener('offline', check)
    return () => {
      listeners.delete(setAccess)
      sub?.unsubscribe()
      removeEventListener('online', check)
      removeEventListener('offline', check)
    }
  }, [])
  return access
}
