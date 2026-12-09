/**
 * A small tap you can feel. Android and others: the Vibration API. iPhone (iOS 18+):
 * Safari has no vibration API, but toggling a native switch control gives a haptic
 * tick, so a hidden one is clicked. Call it from a user action (a tap or swipe).
 * Turned off with localStorage 'hub-haptics' = 'off' (Settings).
 */

export type HapticKind = 'light' | 'success' | 'warning'

let label: HTMLLabelElement | null = null

export function hapticsOn(): boolean {
  try {
    return localStorage.getItem('hub-haptics') !== 'off'
  } catch {
    return true
  }
}

export function setHapticsOn(on: boolean): void {
  try {
    localStorage.setItem('hub-haptics', on ? 'on' : 'off')
  } catch {
    /* private mode */
  }
}

export function haptic(kind: HapticKind = 'light'): void {
  if (!hapticsOn() || typeof document === 'undefined') return
  if (typeof navigator.vibrate === 'function') {
    navigator.vibrate(kind === 'success' ? [8, 40, 12] : kind === 'warning' ? [20, 60, 20] : 8)
    return
  }
  try {
    if (!label) {
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.setAttribute('switch', '')
      input.id = 'hub-haptic'
      input.tabIndex = -1
      input.setAttribute('aria-hidden', 'true')
      input.style.cssText = 'position:fixed;opacity:0;pointer-events:none;width:1px;height:1px;left:-10px'
      label = document.createElement('label')
      label.htmlFor = 'hub-haptic'
      label.setAttribute('aria-hidden', 'true')
      label.style.cssText = 'position:fixed;opacity:0;pointer-events:none;width:1px;height:1px;left:-10px'
      document.body.append(input, label)
    }
    label.click()
    if (kind !== 'light') setTimeout(() => label?.click(), 90)
  } catch {
    /* no haptics here */
  }
}
