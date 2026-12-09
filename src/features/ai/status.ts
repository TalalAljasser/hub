import { useEffect, useState } from 'react'
import { APP_NAME } from '../../config'
import { t } from '../../i18n'
import { AI_CONFIGURED, AiError, friendlyAiError } from '../../lib/ai'
import { useOnline } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { PUSH_URL } from '../../lib/push'
import { serverErrorMessage } from '../profile/serverAccessLogic'

/**
 * Whether Claude can be asked right now: the build has the Hub server, the device is
 * online, the server has a Claude key and AI isn't paused. Checked once and remembered
 * for a while, so the hub, Email and the sheets don't each ask the server.
 */

/** 'paused': the server's off switch, or this month's AI budget is spent. */
export type AiState = 'checking' | 'ready' | 'offline' | 'unavailable' | 'no-key' | 'unreachable' | 'paused'

const TTL = 10 * 60_000
let cached: { state: AiState; at: number } | null = null
let pending: Promise<AiState> | null = null

async function fetchState(): Promise<AiState> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetch(`${PUSH_URL}/status`, { signal: ctrl.signal })
    const data = (await res.json()) as { ai?: boolean; aiPaused?: boolean }
    return !data.ai ? 'no-key' : data.aiPaused ? 'paused' : 'ready'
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
  return state
}

/** What to say when Claude can't be asked. */
export function aiStateText(state: Exclude<AiState, 'ready' | 'checking'>): string {
  switch (state) {
    case 'offline':
      return t('You’re offline. This needs the internet.')
    case 'unavailable':
      return t('AI features need the Hub server, which isn’t set up in this version.')
    case 'no-key':
      return t('AI isn’t available on the Hub server right now.')
    case 'unreachable':
      return t('Couldn’t reach the Hub server. Try again in a moment.')
    case 'paused':
      return t('AI is paused for now. Try again later.')
  }
}

/** A friendly message for anything an AI call throws. */
export function aiErrorText(e: unknown): string {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return aiStateText('offline')
  const err = friendlyAiError(e)
  // Paused or out of budget: every AI entry point says so until the next check.
  if (err instanceof AiError && (err.code === 'ai_paused' || err.code === 'ai_budget')) cached = { state: 'paused', at: Date.now() - TTL + 30 * 60_000 }
  // The shared server helper talks about the "reminder server"; here it's the Hub server.
  if (err instanceof Error && err.message === t('Couldn’t reach the reminder server. Check your connection.')) return t('Couldn’t reach the {app} server. Check your connection.', { app: APP_NAME })
  // AiErrors are already in the app's words; the server's other answers are worded by their status.
  return serverErrorMessage(err, t('Something went wrong. Try again.'))
}

/* ---------- Settings for the AI features (synced) ---------- */

export interface AiPrefs {
  /** The morning brief on the hub */
  brief: boolean
  /** Sorting the inbox, one-line summaries and deadlines in Email */
  mail: boolean
  /** The morning brief as a notification too, at `briefTime` */
  briefPush?: boolean
  /** 'HH:mm' */
  briefTime?: string
}

export const DEFAULT_AI_PREFS: AiPrefs = { brief: true, mail: true, briefPush: false, briefTime: '07:30' }

export function useAiPrefs() {
  return usePref<AiPrefs>('ai', DEFAULT_AI_PREFS)
}
