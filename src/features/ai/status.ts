import { useEffect, useState } from 'react'
import { AI_CONFIGURED } from '../../lib/ai'
import { useOnline } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { PUSH_URL, PushError } from '../../lib/push'
import { OWNER_ONLY_MESSAGE, isOwnerOnlyError, noteServerError, useServerAccess } from '../profile/serverAccess'

/**
 * Whether Claude can be asked right now: the build has the Hub server, the device is
 * online, and the server has a Claude key. Checked once and remembered for a while, so
 * the hub, Email and the sheets don't each ask the server.
 */

/** 'owner-only': the Hub server isn't open to this account yet (features/profile/serverAccess.ts). */
export type AiState = 'checking' | 'ready' | 'offline' | 'unavailable' | 'no-key' | 'unreachable' | 'owner-only'

const TTL = 10 * 60_000
let cached: { state: AiState; at: number } | null = null
let pending: Promise<AiState> | null = null

async function fetchState(): Promise<AiState> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch(`${PUSH_URL}/status`, { signal: ctrl.signal })
    const data = (await res.json()) as { ai?: boolean }
    return data.ai ? 'ready' : 'no-key'
  } catch {
    return navigator.onLine ? 'unreachable' : 'offline'
  } finally {
    clearTimeout(timer)
  }
}

/** The current state; `force` asks the server again. */
export function checkAi(force = false): Promise<AiState> {
  if (!AI_CONFIGURED) return Promise.resolve('unavailable')
  if (!navigator.onLine) return Promise.resolve('offline')
  if (!force && cached && Date.now() - cached.at < TTL) return Promise.resolve(cached.state)
  pending ??= fetchState()
    .then((state) => {
      // A failed check is retried sooner than a good one is.
      cached = { state, at: state === 'ready' || state === 'no-key' ? Date.now() : Date.now() - TTL + 60_000 }
      return state
    })
    .finally(() => {
      pending = null
    })
  return pending
}

/** The AI state for a component; re-checks when the device comes back online. */
export function useAiState(active = true): AiState {
  const online = useOnline()
  const access = useServerAccess()
  const [state, setState] = useState<AiState>(() => (!AI_CONFIGURED ? 'unavailable' : cached && Date.now() - cached.at < TTL ? cached.state : 'checking'))
  useEffect(() => {
    if (!active) return
    let alive = true
    void checkAi().then((s) => alive && setState(s))
    return () => {
      alive = false
    }
  }, [active, online])
  if (AI_CONFIGURED && !online) return 'offline'
  if (AI_CONFIGURED && access === 'owner-only') return 'owner-only'
  return state
}

/** What to say when Claude can't be asked. */
export const AI_STATE_TEXT: Record<Exclude<AiState, 'ready' | 'checking'>, string> = {
  offline: 'You’re offline. This needs the internet.',
  unavailable: 'AI features need the Hub server, which isn’t set up in this version.',
  'no-key': 'AI features turn on once a Claude API key is added to the Hub server.',
  unreachable: 'Couldn’t reach the Hub server. Try again in a moment.',
  'owner-only': OWNER_ONLY_MESSAGE,
}

/** A friendly message for anything an AI call throws. */
export function aiErrorText(e: unknown): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return AI_STATE_TEXT.offline
  // Not open to this account: remembered, so every AI entry point shows the calm note.
  noteServerError(e)
  if (isOwnerOnlyError(e)) return OWNER_ONLY_MESSAGE
  if (e instanceof PushError || e instanceof Error) {
    // The shared server helper talks about the "reminder server"; here it's the Hub server.
    return e.message.replace('the reminder server', 'the Hub server') || 'Something went wrong. Try again.'
  }
  return 'Something went wrong. Try again.'
}

/* ---------- Settings for the AI features (synced) ---------- */

export interface AiPrefs {
  /** The morning brief on the hub */
  brief: boolean
  /** Sorting the inbox, one-line summaries and deadlines in Email */
  mail: boolean
}

export const DEFAULT_AI_PREFS: AiPrefs = { brief: true, mail: true }

export function useAiPrefs() {
  return usePref<AiPrefs>('ai', DEFAULT_AI_PREFS)
}
