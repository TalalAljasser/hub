import { msg } from '../../i18n'
import type { Route } from '../../lib/hooks'

/**
 * Keyboard shortcuts (mostly for the Mac). Single keys only work when you're not
 * typing in a box, so they never steal letters from inputs; ⌘K works everywhere.
 */

export type KeyAction =
  | { kind: 'toggle-search' }
  | { kind: 'search' }
  | { kind: 'new-task' }
  | { kind: 'new-event' }
  | { kind: 'shortcuts' }
  | { kind: 'ask' }
  | { kind: 'go'; route: Route }

/** g then one of these opens that part of Hub. */
export const GO_KEYS: Record<string, Route> = {
  g: 'home',
  t: 'tasks',
  c: 'calendar',
  e: 'mail',
  i: 'ideas',
  f: 'prayer',
  s: 'school',
  h: 'health',
  m: 'money',
  l: 'life',
  ',': 'settings',
}

/** How long after g the second key still counts, ms. */
export const SEQUENCE_MS = 1500

export interface KeyInput {
  key: string
  meta: boolean
  ctrl: boolean
  alt: boolean
  /** Focus is in a text box (or a modal sheet is open) */
  typing: boolean
  /** ms, e.g. event.timeStamp or Date.now() */
  time: number
}

export interface KeyState {
  /** When g was pressed, waiting for the second key */
  gAt: number | null
}

export const IDLE_KEYS: KeyState = { gAt: null }

export function handleKey(state: KeyState, k: KeyInput, opts: { ai: boolean }): { state: KeyState; action?: KeyAction } {
  const key = k.key.length === 1 ? k.key.toLowerCase() : k.key
  if ((k.meta || k.ctrl) && !k.alt && key === 'k') return { state: IDLE_KEYS, action: { kind: 'toggle-search' } }
  if (k.typing || k.meta || k.ctrl || k.alt) return { state: IDLE_KEYS }

  if (state.gAt !== null && k.time - state.gAt <= SEQUENCE_MS) {
    const route = GO_KEYS[key]
    return { state: IDLE_KEYS, action: route ? { kind: 'go', route } : undefined }
  }
  switch (k.key) {
    case 'g':
    case 'G':
      return { state: { gAt: k.time } }
    case '/':
      return { state: IDLE_KEYS, action: { kind: 'search' } }
    case 'n':
      return { state: IDLE_KEYS, action: { kind: 'new-task' } }
    case 'e':
      return { state: IDLE_KEYS, action: { kind: 'new-event' } }
    case '?':
      return { state: IDLE_KEYS, action: { kind: 'shortcuts' } }
    case 'a':
      return { state: IDLE_KEYS, action: opts.ai ? { kind: 'ask' } : undefined }
  }
  return { state: IDLE_KEYS }
}

/** Is this element somewhere you type? */
export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean; type?: string } | null | undefined): boolean {
  if (!el) return false
  if (el.isContentEditable) return true
  const tag = (el.tagName ?? '').toUpperCase()
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag !== 'INPUT') return false
  const type = (el.type ?? 'text').toLowerCase()
  return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(type)
}

/** The list shown in the Shortcuts sheet (labels in English: shown with t(), {app} is the app's name). */
export const SHORTCUT_LIST: { keys: string[]; label: string; ai?: boolean }[] = [
  { keys: ['⌘', 'K'], label: msg('Search and commands') },
  { keys: ['/'], label: msg('Search') },
  { keys: ['N'], label: msg('New task') },
  { keys: ['E'], label: msg('New event') },
  { keys: ['A'], label: msg('Ask {app}'), ai: true },
  { keys: ['?'], label: msg('These shortcuts') },
  { keys: ['Esc'], label: msg('Close') },
]

export const GO_LIST: { key: string; label: string }[] = [
  { key: 'G', label: msg('Hub') },
  { key: 'T', label: msg('Tasks') },
  { key: 'C', label: msg('Calendar') },
  { key: 'E', label: msg('Email') },
  { key: 'I', label: msg('Ideas') },
  { key: 'F', label: msg('Faith') },
  { key: 'S', label: msg('School') },
  { key: 'H', label: msg('Health') },
  { key: 'M', label: msg('Money') },
  { key: 'L', label: msg('Life') },
  { key: ',', label: msg('Settings') },
]
