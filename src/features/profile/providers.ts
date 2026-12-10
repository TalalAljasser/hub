import { useEffect, useState } from 'react'
import { SYNC_URL, db } from '../../db'
import { PUSH_URL, serverApi } from '../../lib/push'

/**
 * What the Hub server offers this account (GET /status): which connections are open to
 * everyone yet (the rest show "Coming soon"), whether AI is paused, and which Claude key
 * this account's AI runs on. Asked once and remembered for a while, per sync account.
 *
 *   const open = useProviderAvailable('whoop')   // false: show "Coming soon"
 */

export type ProviderId = 'gmail' | 'outlook' | 'gcal' | 'whoop' | 'bank'

export interface ServerStatus {
  ai?: boolean
  aiPaused?: boolean
  /** Connections this account may start (missing: an older server, where all are open). */
  providers?: Partial<Record<ProviderId, boolean>>
  /** Signed in only: the Claude key this account's AI runs on ('server': the owner's), null for none yet. */
  aiKey?: 'server' | 'own' | null
  /** The last four characters of their own key. */
  aiKeyHint?: string
}

const TTL = 10 * 60_000

let cached: { user: string; status: ServerStatus; at: number } | null = null
let pending: Promise<ServerStatus | null> | null = null
const listeners = new Set<(s: ServerStatus | null) => void>()

function signedInUser(): string {
  if (!SYNC_URL) return ''
  const u = db.cloud.currentUser.value
  return u?.isLoggedIn ? (u.userId ?? '') : ''
}

async function fetchStatus(user: string): Promise<ServerStatus | null> {
  if (!PUSH_URL || !navigator.onLine) return null
  try {
    // Signed in: this account's own answer (testers see more; their Claude key). Otherwise what's open to everyone.
    if (user) return await serverApi<ServerStatus>('/status')
    const res = await fetch(`${PUSH_URL}/status`)
    return res.ok ? ((await res.json()) as ServerStatus) : null
  } catch {
    return null
  }
}

/** The server's answer for this account; `force` asks again. Null when it can't be had. */
export function serverStatus(force = false): Promise<ServerStatus | null> {
  const user = signedInUser()
  if (!force && cached && cached.user === user && Date.now() - cached.at < TTL) return Promise.resolve(cached.status)
  pending ??= fetchStatus(user)
    .then((status) => {
      if (status) cached = { user, status, at: Date.now() }
      for (const l of listeners) l(status ?? cached?.status ?? null)
      return status ?? (cached?.user === user ? cached.status : null)
    })
    .finally(() => {
      pending = null
    })
  return pending
}

/** The server's answer for a component (null until known, or when it can't be had). */
export function useServerStatus(force = false): ServerStatus | null {
  const [status, setStatus] = useState<ServerStatus | null>(() => (cached && cached.user === signedInUser() ? cached.status : null))
  useEffect(() => {
    let alive = true
    const update = (s: ServerStatus | null) => alive && setStatus(s)
    listeners.add(update)
    void serverStatus(force).then(update)
    return () => {
      alive = false
      listeners.delete(update)
    }
  }, [force])
  return status
}

/**
 * Whether this account may connect `provider` (Gmail, Outlook, Google Calendar, Whoop, the
 * bank). True until the server says otherwise, so nothing flickers; a refused connection
 * is also turned away by the server itself.
 */
export function useProviderAvailable(provider: ProviderId): boolean {
  const status = useServerStatus()
  return status?.providers?.[provider] ?? true
}
