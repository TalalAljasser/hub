import { describe, expect, it } from 'vitest'
import { settingsPageFor } from './settingsPages'

const page = (query: string) => settingsPageFor(new URLSearchParams(query))?.id ?? null

describe('settingsPageFor', () => {
  it('shows the list of pages with no tab or focus', () => {
    expect(page('')).toBeNull()
    expect(page('tab=nope')).toBeNull()
    expect(page('focus=constructor')).toBeNull()
  })

  it('opens the page named by tab', () => {
    expect(page('tab=notifications')).toBe('notifications')
    expect(page('tab=about')).toBe('about')
  })

  it('opens the page holding a focused card, old links included', () => {
    expect(page('focus=profile')).toBe('you')
    expect(page('focus=location')).toBe('you')
    expect(page('focus=reminders')).toBe('notifications')
    expect(page('focus=music')).toBe('connections')
    expect(page('focus=connections')).toBe('connections')
    expect(page('focus=data')).toBe('privacy')
    expect(page('focus=delete-account')).toBe('sync')
  })

  it('lets tab win over focus', () => {
    expect(page('tab=appearance&focus=music')).toBe('appearance')
  })
})
