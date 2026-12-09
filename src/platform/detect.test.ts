import { describe, expect, it } from 'vitest'
import { biometricName, deviceKind, installHelpFor } from './detect'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
const MAC_SAFARI = IPAD
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const MAC_FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const WIN_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'

describe('deviceKind', () => {
  it('tells devices apart', () => {
    expect(deviceKind(IPHONE)).toBe('iphone')
    expect(deviceKind(IPAD, 5)).toBe('ipad')
    expect(deviceKind(MAC_SAFARI, 0)).toBe('mac')
    expect(deviceKind(ANDROID)).toBe('android')
    expect(deviceKind(WIN_EDGE)).toBe('windows')
    expect(deviceKind('curl/8')).toBe('other')
  })
})

describe('installHelpFor', () => {
  it('picks the right install steps', () => {
    expect(installHelpFor(IPHONE)).toBe('ios')
    expect(installHelpFor(IPAD, 5)).toBe('ios')
    expect(installHelpFor(MAC_SAFARI)).toBe('mac-safari')
    expect(installHelpFor(MAC_CHROME)).toBe('desktop-chromium')
    expect(installHelpFor(WIN_EDGE)).toBe('desktop-chromium')
    expect(installHelpFor(ANDROID)).toBe('android')
    expect(installHelpFor(MAC_FIREFOX)).toBe('other')
  })
})

describe('biometricName', () => {
  it('uses the device’s own words', () => {
    expect(biometricName('mac')).toBe('Touch ID')
    expect(biometricName('windows')).toBe('Windows Hello')
    expect(biometricName('iphone')).toBe('Face ID / Touch ID')
  })
})
