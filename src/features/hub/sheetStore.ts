import { useSyncExternalStore } from 'react'

/**
 * The sheets the hub can open from anywhere: buttons on the hub, ⌘K commands and
 * keyboard shortcuts all call openSheet(); <HubSheets /> (mounted once in App, above
 * any open section) shows the current one. One at a time.
 */

export type HubSheet =
  | { kind: 'ask'; initial?: string }
  | { kind: 'brain-dump' }
  /** A photo of a poster or timetable (events), or a receipt (a payment). */
  | { kind: 'snap'; mode?: 'events' | 'receipt' }
  | { kind: 'plan-day' }
  | { kind: 'weekly-review' }
  | { kind: 'new-task' }
  | { kind: 'new-event' }
  | { kind: 'shortcuts' }
  | { kind: 'countdowns'; editId?: string; adding?: boolean }
  | { kind: 'routines'; runId?: string }

let current: HubSheet | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

export function openSheet(sheet: HubSheet): void {
  current = sheet
  emit()
}

export function closeSheet(): void {
  if (!current) return
  current = null
  emit()
}

export function currentSheet(): HubSheet | null {
  return current
}

export function useHubSheet(): HubSheet | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => current,
  )
}
