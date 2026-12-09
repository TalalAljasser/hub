import { describe, expect, it } from 'vitest'
import { FRIEND, GMAIL_SCOPES, OWNER, STRANGER, call, claimAs, comeBack, h, makeEnv, register, startSignIn, setUpServer } from '../test/harness'

setUpServer()

const STARTS = [
  { provider: 'gmail', path: '/mail/google/start' },
  { provider: 'gcal', path: '/gcal/start' },
  { provider: 'whoop', path: '/whoop/start' },
  { provider: 'bank', path: '/bank/start' },
]

describe('connections that aren’t public yet', () => {
  it.each(STARTS)('refuses to start $provider for anyone but the owner and testers', async ({ path }) => {
    h.env = makeEnv({ PUBLIC_PROVIDERS: '', TESTER_SUBS_SHA256: h.friendId })
    const stranger = await register(STRANGER)
    expect(await call('POST', path, { auth: stranger.auth, body: {} })).toMatchObject({ status: 403, data: { error: 'This connection is coming soon.', code: 'provider_unavailable' } })
    expect([...h.kv.keys()].filter((k) => k.includes('-state:'))).toEqual([])
    for (const who of [OWNER, FRIEND]) {
      const d = await register(who)
      expect((await call('POST', path, { auth: d.auth, body: {} })).status).toBe(200)
    }
  })

  it('opens each one to everyone once it’s listed as public', async () => {
    h.env = makeEnv({ PUBLIC_PROVIDERS: 'whoop, bank' })
    const stranger = await register(STRANGER)
    expect((await call('POST', '/whoop/start', { auth: stranger.auth, body: {} })).status).toBe(200)
    expect((await call('POST', '/bank/start', { auth: stranger.auth, body: {} })).status).toBe(200)
    expect((await call('POST', '/mail/google/start', { auth: stranger.auth, body: {} })).status).toBe(403)
  })

  it('tells each user what they can connect, in /status and each status', async () => {
    h.env = makeEnv({ PUBLIC_PROVIDERS: 'whoop', TESTER_SUBS_SHA256: h.friendId, MS_CLIENT_ID: 'ms', MS_CLIENT_SECRET: 's', MS_TENANT_ID: 't' })
    const stranger = await register(STRANGER)
    const tester = await register(FRIEND)
    expect((await call('GET', '/status')).data).toMatchObject({ providers: { gmail: false, outlook: false, gcal: false, whoop: true, bank: false } })
    expect((await call('GET', '/status', { auth: stranger.auth })).data).toMatchObject({ providers: { gmail: false, outlook: false, gcal: false, whoop: true, bank: false } })
    expect((await call('GET', '/status', { auth: tester.auth })).data).toMatchObject({ providers: { gmail: true, outlook: true, gcal: true, whoop: true, bank: true } })
    // The older status calls say "not set up", so an older app offers no Connect button.
    expect((await call('GET', '/mail/status', { auth: stranger.auth })).data).toMatchObject({ google: { configured: false }, microsoft: { configured: false } })
    expect((await call('GET', '/gcal/status', { auth: stranger.auth })).data).toMatchObject({ configured: false })
    expect((await call('GET', '/bank/status', { auth: stranger.auth })).data).toMatchObject({ configured: false })
    expect((await call('GET', '/whoop/summary', { auth: stranger.auth })).data).toMatchObject({ configured: true })
    expect((await call('GET', '/mail/status', { auth: tester.auth })).data).toMatchObject({ google: { configured: true }, microsoft: { configured: true } })
    // Not set up on the server at all: nobody can.
    h.env = makeEnv({ WHOOP_CLIENT_ID: undefined })
    expect((await call('GET', '/status', { auth: tester.auth })).data).toMatchObject({ providers: { whoop: false } })
  })

  it('keeps a connection working for someone who connected before it was closed to them', async () => {
    const theirs = await register(STRANGER)
    const { claim } = await comeBack(`/mail/google/callback?state=${await startSignIn(theirs, '/mail/google/start')}&code=c&scope=${encodeURIComponent(GMAIL_SCOPES)}`)
    expect(await claimAs(theirs, claim)).toMatchObject({ result: 'connected' })
    h.env = makeEnv({ PUBLIC_PROVIDERS: '' })
    expect((await call('GET', '/mail/status', { auth: theirs.auth })).data).toMatchObject({ google: { configured: true, connected: true } })
  })
})
