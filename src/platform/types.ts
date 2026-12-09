import type { HapticKind } from '../lib/haptics'
import type { DeviceKind, InstallHelp } from './detect'

/**
 * Everything Hub asks of the device, behind one interface. The web version (web.ts)
 * uses browser APIs; a native wrapper (Capacitor, see docs/NATIVE.md) can supply its
 * own with the same shape, and nothing else in the app has to change.
 */
export interface HubPlatform {
  /** 'web' in a browser or the installed web app; 'ios' / 'android' inside a native app. */
  readonly name: 'web' | 'ios' | 'android'
  readonly device: DeviceKind
  /** A tap you can feel. Call it from a user action (a tap or swipe). */
  haptic(kind?: HapticKind): void
  /** The share sheet; where there's none, the text or link is copied instead. */
  share(content: ShareContent): Promise<ShareResult>
  /** Copies text. False when the browser refused. */
  copy(text: string): Promise<boolean>
  /** Opens a link outside Hub: the app it belongs to (Spotify, Maps…) or the browser. */
  openExternal(url: string): void
  notifications: {
    state(): NotificationState
    /** Asks for permission. On iPhone call it straight from a tap. */
    request(): Promise<NotificationState>
  }
  storage: {
    /** Asks the device not to clear Hub's data when space runs low. */
    persist(): Promise<boolean>
    /** null when the device can't say. */
    persisted(): Promise<boolean | null>
    /** Bytes used, or null when unknown. */
    usage(): Promise<number | null>
  }
  /** The number on the app icon; 0 clears it. Does nothing where icons have no badges. */
  setBadge(count: number): Promise<void>
  /** Running as an installed app (Home Screen, Dock or native), not in a browser tab. */
  installed(): boolean
  /** Which install steps fit this device. */
  installHelp(): InstallHelp
}

export interface ShareContent {
  title?: string
  text?: string
  url?: string
  files?: File[]
}

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

/**
 * 'prompt': not asked yet. 'install': iPhone/iPad in Safari, where notifications only
 * work once Hub is added to the Home Screen.
 */
export type NotificationState = 'granted' | 'denied' | 'prompt' | 'install' | 'unsupported'
