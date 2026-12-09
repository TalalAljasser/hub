/**
 * What kind of device and browser Hub is running on, from the user agent. Plain
 * functions (no window access) so they can be tested.
 */

export type DeviceKind = 'iphone' | 'ipad' | 'mac' | 'android' | 'windows' | 'other'

/** iPadOS asks for desktop sites, so an iPad looks like a Mac with a touch screen. */
export function deviceKind(ua: string, maxTouchPoints = 0): DeviceKind {
  if (/iPhone|iPod/.test(ua)) return 'iphone'
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1)) return 'ipad'
  if (/Android/.test(ua)) return 'android'
  if (/Macintosh/.test(ua)) return 'mac'
  if (/Windows/.test(ua)) return 'windows'
  return 'other'
}

/** How Hub gets installed here, so the Install card shows the right steps. */
export type InstallHelp = 'ios' | 'mac-safari' | 'desktop-chromium' | 'android' | 'other'

export function installHelpFor(ua: string, maxTouchPoints = 0): InstallHelp {
  const kind = deviceKind(ua, maxTouchPoints)
  if (kind === 'iphone' || kind === 'ipad') return 'ios'
  if (kind === 'android') return 'android'
  const chromium = /Chrome\/|Chromium\/|Edg\//.test(ua)
  if (kind === 'mac' && !chromium && !/Firefox\//.test(ua) && /Safari\//.test(ua)) return 'mac-safari'
  if (chromium) return 'desktop-chromium'
  return 'other'
}

/** What the device calls unlocking with your face or finger. */
export function biometricName(kind: DeviceKind): string {
  switch (kind) {
    case 'mac':
      return 'Touch ID'
    case 'iphone':
    case 'ipad':
      return 'Face ID / Touch ID'
    case 'windows':
      return 'Windows Hello'
    case 'android':
      return 'fingerprint or face unlock'
    default:
      return 'Face ID / Touch ID'
  }
}
