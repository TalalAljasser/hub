import { useEffect, useRef } from 'react'
import { AI_CONFIGURED } from '../../lib/ai'
import { haptic } from '../../lib/haptics'
import type { Route } from '../../lib/hooks'
import { closeSheet, currentSheet, openSheet } from './sheetStore'
import { IDLE_KEYS, handleKey, isTypingTarget, type KeyState } from './shortcuts'

/**
 * Keyboard shortcuts for the whole app (see shortcuts.ts). ⌘K toggles search anywhere;
 * single keys are ignored while typing, while a sheet or search is open, and while
 * the app is locked.
 */
export function useShortcuts(opts: {
  enabled: boolean
  searching: boolean
  setSearching: (fn: (open: boolean) => boolean) => void
  go: (r: Route) => void
}): void {
  const ref = useRef(opts)
  useEffect(() => {
    ref.current = opts
  })

  useEffect(() => {
    let state: KeyState = IDLE_KEYS
    const onKey = (e: KeyboardEvent) => {
      const o = ref.current
      if (!o.enabled || e.defaultPrevented || e.repeat) return
      // A sheet that isn't the section panel counts as typing: keys belong to it.
      const modal = !!document.querySelector('[role="dialog"][aria-modal="true"]:not([data-panel]):not([data-closing])')
      const typing = isTypingTarget(e.target as HTMLElement | null) || modal || o.searching
      const res = handleKey(state, { key: e.key, meta: e.metaKey, ctrl: e.ctrlKey, alt: e.altKey, typing, time: e.timeStamp }, { ai: AI_CONFIGURED })
      state = res.state
      const a = res.action
      if (!a) return
      e.preventDefault()
      switch (a.kind) {
        case 'toggle-search':
          if (!o.searching) closeSheet()
          o.setSearching((s) => !s)
          return
        case 'search':
          o.setSearching(() => true)
          return
        case 'new-task':
          openSheet({ kind: 'new-task' })
          return
        case 'new-event':
          openSheet({ kind: 'new-event' })
          return
        case 'shortcuts':
          openSheet({ kind: 'shortcuts' })
          return
        case 'ask':
          openSheet({ kind: 'ask' })
          return
        case 'go':
          if (currentSheet()) closeSheet()
          haptic()
          o.go(a.route)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
