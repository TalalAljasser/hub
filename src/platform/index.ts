import type { MouseEvent } from 'react'
import type { HubPlatform } from './types'
import { webPlatform } from './web'

/**
 * The device layer: haptics, share sheet, notifications permission, opening other
 * apps, storage and the app badge. Use `platform` instead of calling browser APIs
 * directly, so a native build (docs/NATIVE.md) only has to swap the implementation
 * here, e.g. `Capacitor.isNativePlatform() ? nativePlatform : webPlatform`.
 */
export const platform: HubPlatform = webPlatform

/**
 * Props for a link that leaves Hub (a playlist, a map, a calendar site). On the web
 * it's a normal new-tab link, so long-press and ⌘-click still work; a native build
 * hands it to the system so the right app opens.
 */
export function externalLink(url: string): { href: string; target: string; rel: string; onClick: (e: MouseEvent) => void } {
  return {
    href: url,
    target: '_blank',
    rel: 'noreferrer',
    onClick: (e) => {
      platform.haptic()
      if (platform.name === 'web') return
      e.preventDefault()
      platform.openExternal(url)
    },
  }
}

export { biometricName, deviceKind, installHelpFor, type DeviceKind, type InstallHelp } from './detect'
export type { HubPlatform, NotificationState, ShareContent, ShareResult } from './types'
