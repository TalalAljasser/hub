import { useCallback, useEffect, useRef, useState } from 'react'

/** Whether to show a change saved elsewhere: only if the box still holds what was last saved. */
export function takesRemote(draft: string, seen: string, saved: string): boolean {
  return draft.trim() === seen.trim() && draft.trim() !== saved
}

/**
 * A notes box over a saved field: saved on blur, and also when it closes or the app is left,
 * since going Back or closing the app never blurs it. Returns [draft, type, flush].
 */
export function useNotesDraft(saved: string, write: (value: string) => Promise<unknown>) {
  const [draft, setDraft] = useState(saved)
  const [seen, setSeen] = useState(saved)
  if (saved !== seen) {
    setSeen(saved)
    if (takesRemote(draft, seen, saved)) setDraft(saved)
  }
  // The write waiting to happen; it holds the record it was typed into.
  const pending = useRef<(() => Promise<unknown>) | null>(null)

  const flush = useCallback(async () => {
    const run = pending.current
    pending.current = null
    await run?.()
  }, [])

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && void flush()
    const onLeave = () => void flush()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onLeave)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onLeave)
      void flush()
    }
  }, [flush])

  function type(value: string) {
    setDraft(value)
    // Spaces alone are no change: writing them could undo one from another device.
    pending.current = value.trim() === saved.trim() ? null : () => write(value)
  }

  return [draft, type, flush] as const
}
