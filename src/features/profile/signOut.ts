import { db, getSetting } from '../../db'
import { DEFAULT_PUSH, PUSH_CONFIGURED, rememberDeviceOwner, turnOff, type PushState } from '../../lib/push'
import { forgetHealthLink } from '../health/appleHealthApi'
import { resetServerAccess } from './serverAccess'

/**
 * Dexie Cloud's sign-out empties every table on the device, the per-device kv too. Put the
 * device's own settings back (app lock, location, hub layout, and its reminder
 * registration: without it signing in again registers a second device and every reminder
 * arrives twice), then stop this device's reminders, as a signed-out device can't keep them
 * current. Account things (secret links, Whoop data) stay cleared.
 */
const KEEP_ON_SIGN_OUT = ['lock', 'push', 'push-once', 'prayer', 'auto-located', 'hub-grid']

interface Watchable {
  subscribe(next: (user: { isLoggedIn?: boolean }) => void): { unsubscribe(): void }
}

/**
 * Resolves once nobody is signed in any more. Dexie Cloud's own logout() only settles after
 * a fresh download, which never comes offline, though the device is already emptied by then.
 * Rejects when the sign-out didn't happen (cancelled at "you have unsynced changes").
 */
export function untilSignedOut(logout: () => Promise<unknown>, user: Watchable): Promise<void> {
  return new Promise((resolve, reject) => {
    let wasIn = false
    let watching: { unsubscribe(): void } | undefined
    const done = () => {
      watching?.unsubscribe()
      resolve()
    }
    watching = user.subscribe((u) => {
      if (u.isLoggedIn) wasIn = true
      else if (wasIn) done()
    })
    logout().then(done, (e: unknown) => {
      watching?.unsubscribe()
      reject(e)
    })
  })
}

export async function signOut(): Promise<void> {
  await rememberDeviceOwner()
  const kept = await db.kv.where('key').anyOf(KEEP_ON_SIGN_OUT).toArray()
  try {
    await untilSignedOut(() => db.cloud.logout(), db.cloud.currentUser)
  } finally {
    await db.kv.bulkPut(kept)
    resetServerAccess()
  }
  // Only reached once signed out: the next person mustn't be shown this account's link.
  forgetHealthLink()
  if (PUSH_CONFIGURED && (await getSetting<PushState>('push', DEFAULT_PUSH)).on) await turnOff().catch(() => {})
}
