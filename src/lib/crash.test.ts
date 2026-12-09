import { describe, expect, it } from 'vitest'
import { crashReport, whereFrom } from './crash'

describe('crash reports', () => {
  it('names only the part of the app, not ids or search words', () => {
    expect(whereFrom('#/money/abc123?q=rent')).toBe('#/money')
    expect(whereFrom('#/settings?tab=privacy')).toBe('#/settings')
    expect(whereFrom('')).toBe('#/')
  })

  it('sends the error, the version and where, and nothing for an empty error', () => {
    const r = crashReport(new TypeError('x is undefined'), '#/tasks/1')
    expect(r).toMatchObject({ message: 'TypeError: x is undefined', version: expect.any(String), where: '#/tasks' })
    expect(r?.stack).toContain('crash.test')
    expect(crashReport(undefined)).toBeNull()
    expect(crashReport('boom')).toMatchObject({ message: 'boom' })
  })
})
