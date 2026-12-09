import { afterEach, describe, expect, it, vi } from 'vitest'
import { call, setUpServer } from '../test/harness'
import { cleanReport, scrub } from './crash'

setUpServer()

afterEach(() => {
  vi.restoreAllMocks()
})

describe('crash reports', () => {
  it('logs what went wrong, without query strings, email addresses or long numbers', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await call('POST', '/crash', {
      body: { message: 'TypeError: x is undefined (for sam@example.com)', stack: 'at f (https://example.com/hub/assets/index.js?token=abc:1:2)\nat 1234567890', version: '1.0.0', where: '#/money', lang: 'ar', extra: 'dropped' },
    })
    expect(res.status).toBe(204)
    const report = logged.mock.calls.find((c) => c[0] === 'app crash')?.[1]
    expect(report).toEqual({ message: 'TypeError: x is undefined (for <email>)', stack: 'at f (https://example.com/hub/assets/index.js)\nat <number>', version: '1.0.0', where: '#/money', lang: 'ar' })
  })

  it('needs a message, and turns away floods from one sender', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await call('POST', '/crash', { body: { stack: 'x' } })).status).toBe(400)
    // The empty one counted too.
    const statuses = []
    for (let i = 0; i < 6; i++) statuses.push((await call('POST', '/crash', { body: { message: 'boom' } })).status)
    expect(statuses.filter((s) => s === 204)).toHaveLength(4)
    expect(statuses.at(-1)).toBe(429)
  })

  it('keeps only fields of the expected shape', () => {
    expect(cleanReport({ message: 'm', version: '1.0 <script>', where: 'https://evil', lang: 'fr' })).toEqual({ message: 'm' })
    expect(scrub('see https://a.b/c#secret and https://a.b/d?q=1')).toBe('see https://a.b/c and https://a.b/d')
  })
})
