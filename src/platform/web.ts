import { haptic } from '../lib/haptics'
import { deviceKind, installHelpFor, type DeviceKind } from './detect'
import type { HubPlatform, NotificationState, ShareContent, ShareResult } from './types'

/** Hub in a browser or installed from it (a PWA): everything through web APIs. */

type BadgeNavigator = Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> }

const hasWindow = () => typeof window !== 'undefined' && typeof navigator !== 'undefined'

function installed(): boolean {
  if (!hasWindow()) return false
  return matchMedia('(display-mode: standalone)').matches || !!(navigator as Navigator & { standalone?: boolean }).standalone
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older browsers, or no permission: the old way.
    try {
      const area = document.createElement('textarea')
      area.value = text
      area.setAttribute('readonly', '')
      area.style.cssText = 'position:fixed;opacity:0;left:-9999px'
      document.body.append(area)
      area.select()
      const ok = document.execCommand('copy')
      area.remove()
      return ok
    } catch {
      return false
    }
  }
}

async function share(content: ShareContent): Promise<ShareResult> {
  if (typeof navigator.share === 'function') {
    const data: ShareData = { title: content.title, text: content.text, url: content.url, ...(content.files?.length ? { files: content.files } : {}) }
    if (!navigator.canShare || navigator.canShare(data)) {
      try {
        await navigator.share(data)
        return 'shared'
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
        // Otherwise fall through to copying.
      }
    }
  }
  const text = [content.text, content.url].filter(Boolean).join('\n')
  return text && (await copy(text)) ? 'copied' : 'failed'
}

function notificationState(): NotificationState {
  if (!hasWindow()) return 'unsupported'
  if ('Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window) {
    const p = Notification.permission
    return p === 'default' ? 'prompt' : p
  }
  const kind = deviceKind(navigator.userAgent, navigator.maxTouchPoints)
  return (kind === 'iphone' || kind === 'ipad') && !installed() ? 'install' : 'unsupported'
}

let device: DeviceKind | null = null

export const webPlatform: HubPlatform = {
  name: 'web',
  get device() {
    device ??= hasWindow() ? deviceKind(navigator.userAgent, navigator.maxTouchPoints) : 'other'
    return device
  },
  haptic,
  share,
  copy,
  openExternal(url) {
    window.open(url, '_blank', 'noopener,noreferrer')
  },
  notifications: {
    state: notificationState,
    async request() {
      const now = notificationState()
      if (now !== 'prompt') return now
      try {
        const p = await Notification.requestPermission()
        return p === 'default' ? 'prompt' : p
      } catch {
        return notificationState()
      }
    },
  },
  storage: {
    async persist() {
      try {
        if (!navigator.storage?.persist) return false
        if (await navigator.storage.persisted()) return true
        return await navigator.storage.persist()
      } catch {
        return false
      }
    },
    async persisted() {
      try {
        return navigator.storage?.persisted ? await navigator.storage.persisted() : null
      } catch {
        return null
      }
    },
    async usage() {
      try {
        return (await navigator.storage?.estimate?.())?.usage ?? null
      } catch {
        return null
      }
    },
  },
  async setBadge(count) {
    const nav = navigator as BadgeNavigator
    try {
      if (count > 0) await nav.setAppBadge?.(count)
      else await nav.clearAppBadge?.()
    } catch {
      /* not allowed here */
    }
  },
  installed,
  installHelp() {
    return hasWindow() ? installHelpFor(navigator.userAgent, navigator.maxTouchPoints) : 'other'
  },
}
