import type { UserLogin } from 'dexie-cloud-addon'
import { SYNC_URL, db } from '../../db'
import { t } from '../../i18n'
import { PUSH_URL } from '../../lib/push'
import { untilSignedOut } from '../profile/signOut'

/**
 * Deleting your Hub account, for good:
 * 1. the Hub server deletes everything it keeps for you (devices, reminders, email, Whoop
 *    and bank connections, secret links, AI history) and, when it can, your sync account;
 * 2. if the server couldn't delete the sync account, the app asks Dexie Cloud itself;
 * 3. this device forgets everything: notifications off, signed out, local data deleted.
 * Other devices are signed out the next time they try to sync.
 */

/** Settings on this device that survive (they're about the device, not the account). */
const KEEP_LOCAL = ['hub-lang', 'hub-digits']

/** A current sync sign-in token (it proves to the server that this is you). */
async function freshToken(): Promise<{ token: string; userId: string }> {
  const fresh = (u?: Partial<UserLogin>) =>
    !!u?.isLoggedIn && !!u.accessToken && (!u.accessTokenExpiration || new Date(u.accessTokenExpiration).getTime() > Date.now() + 60_000)
  let user: Partial<UserLogin> | undefined = db.cloud.currentUser.value
  if (!user?.isLoggedIn) throw new Error(t('Sign in to sync first, then try again.'))
  if (!fresh(user)) {
    // Syncing renews the sign-in token.
    await db.cloud.sync({ wait: true, purpose: 'pull' }).catch(() => {})
    const logins = (await db.table('$logins').toArray()) as UserLogin[]
    user = logins.find((l) => l.isLoggedIn) ?? db.cloud.currentUser.value
  }
  if (!fresh(user) || !user?.userId) throw new Error(t('Couldn’t confirm your sign-in. Check your connection and try again.'))
  return { token: user.accessToken!, userId: user.userId }
}

/** Step 1: the server's copy. Resolves to whether it deleted the sync account too. */
async function deleteOnServer(token: string): Promise<boolean> {
  if (!PUSH_URL) return false
  let res: Response
  try {
    res = await fetch(`${PUSH_URL}/account/delete`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
  } catch {
    throw new Error(t('Couldn’t reach the Hub server. Check your connection and try again.'))
  }
  const data = (await res.json().catch(() => ({}))) as { sync?: string }
  if (!res.ok) throw new Error(t('The Hub server couldn’t delete your account just now. Nothing was deleted on this device. Try again later.'))
  return data.sync === 'deleted'
}

/** Step 2: the sync account, asked directly (anyone may delete their own). */
async function deleteSyncUser(token: string, userId: string): Promise<void> {
  if (!SYNC_URL) return
  let res: Response
  try {
    res = await fetch(`${SYNC_URL.replace(/\/+$/, '')}/users/${encodeURIComponent(userId)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
  } catch {
    throw new Error(t('Couldn’t reach the sync service. Check your connection and try again.'))
  }
  if (!res.ok && res.status !== 404) throw new Error(t('Your sync account couldn’t be deleted just now. Try again later.'))
}

/** Step 3: this device forgets everything. */
async function wipeThisDevice(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    const sub = await reg?.pushManager?.getSubscription()
    await sub?.unsubscribe()
  } catch {
    /* no notifications here */
  }
  // The account is gone, so the download that logout() waits for may never come.
  await untilSignedOut(() => db.cloud.logout({ force: true }), db.cloud.currentUser).catch(() => {})
  db.close()
  await db.delete().catch(() => {})
  try {
    const kept = KEEP_LOCAL.map((k) => [k, localStorage.getItem(k)] as const)
    localStorage.clear()
    for (const [k, v] of kept) if (v !== null) localStorage.setItem(k, v)
    sessionStorage.clear()
  } catch {
    /* private mode */
  }
}

/** Deletes the account everywhere, then this device's copy. Throws an Error with a message fit to show (nothing on this device is deleted then). */
export async function deleteAccount(): Promise<void> {
  const { token, userId } = await freshToken()
  const syncGone = await deleteOnServer(token)
  if (!syncGone) await deleteSyncUser(token, userId)
  await wipeThisDevice()
}
