import { describe, expect, it, vi } from 'vitest'
import {
  APP,
  CALENDAR_SCOPES,
  FRIEND,
  GMAIL_SCOPES,
  ORIGIN,
  OWNER,
  STRANGER,
  call,
  claimAs,
  comeBack,
  fakeBrowser,
  h,
  keysLike,
  makeEnv,
  newLink,
  post,
  register,
  rows,
  signInToken,
  startSignIn,
  stored,
  setUpServer,
  type TestDevice,
} from '../test/harness'
import { CLAIM_TTL, testerIds, userKey } from './users'
import type { Env } from './util'

setUpServer()

/* ---------- Who gets in ---------- */

describe('who can use the server', () => {
  it('lets in anyone signed in to sync, with a device of their own', async () => {
    const theirs = await register(STRANGER)
    expect(h.dexieChecks).toBe(1)
    expect((await call('GET', '/devices', { auth: theirs.auth })).data).toEqual([{ id: theirs.id, name: 'iPhone', subscribed: false, prayers: false, me: true }])
    expect(await rows('SELECT uid, name FROM devices')).toEqual([{ uid: h.strangerId, name: 'iPhone' }])
    // Only the key's hash is kept.
    const [{ key_hash }] = await rows<{ key_hash: string }>('SELECT key_hash FROM devices')
    expect(theirs.auth).not.toContain(key_hash)
    // Nothing in the shared part of KV (no list of users to race on).
    expect([...h.kv.keys()]).toEqual([])
  })

  it('refuses anything that isn’t a valid sign-in', async () => {
    const expired = (() => {
      const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
      return `${part({})}.${part({ sub: STRANGER, aud: 'https://db.dexie.example', exp: 1 })}.sig`
    })()
    for (const auth of ['Bearer not-a-token', `Bearer ${expired}`, undefined]) {
      const res = await call('POST', '/devices', { auth, body: { name: 'iPhone' } })
      expect(res).toMatchObject({ status: 401, data: { error: 'Sign in to sync on this device first.' } })
    }
    expect(h.dexieChecks).toBe(0)
    // A token Dexie Cloud doesn't accept.
    vi.stubGlobal('fetch', async () => new Response(null, { status: 401 }))
    expect((await call('POST', '/devices', { auth: `Bearer ${signInToken(STRANGER)}` })).status).toBe(401)
    expect(await rows('SELECT id FROM devices')).toEqual([])
  })

  it('refuses a device key that doesn’t match', async () => {
    const theirs = await register(STRANGER)
    expect(await call('GET', '/devices', { auth: `Device ${theirs.id}.wrong` })).toMatchObject({ status: 401, data: { error: 'Unknown device' } })
    expect(await call('GET', '/devices', { auth: 'Device made-up.key' })).toMatchObject({ status: 401, data: { error: 'Unknown device' } })
  })

  it('reads the testers list leniently', () => {
    const e = { TESTER_SUBS_SHA256: ` ${'B'.repeat(64)}, ${'a'.repeat(64)},not-a-hash,,${'b'.repeat(64)}\n${'c'.repeat(64)} ` } as Env
    expect(testerIds(e)).toEqual(['b'.repeat(64), 'a'.repeat(64), 'c'.repeat(64)])
    expect(testerIds({} as Env)).toEqual([])
  })

  it('answers /status for anyone without saying anything about the owner', async () => {
    const mine = await register(OWNER)
    await call('PUT', `/devices/${mine.id}`, { auth: mine.auth, body: { sub: fakeBrowser('owner').sub } })
    const open = await call('GET', '/status')
    expect(open.data).toEqual({ active: false, ai: true, aiPaused: false, providers: { gmail: true, outlook: false, gcal: true, whoop: true, bank: true } })
    // Signed in, it's about you.
    const theirs = await register(STRANGER)
    expect((await call('GET', '/status', { auth: theirs.auth })).data).toMatchObject({ active: false, ai: true, aiPaused: false, plus: false, allowance: { used: 0, limit: 30 } })
    expect((await call('GET', '/status', { auth: mine.auth })).data).toMatchObject({ active: true, allowance: { used: 0, limit: null } })
  })
})

/* ---------- Everyone apart ---------- */

describe('each user’s things', () => {
  it('are kept apart, the owner’s included: devices, reminders, Siri inbox, Apple Pay and Apple Health', async () => {
    const mine = await register(OWNER)
    const theirs = await register(FRIEND)

    // Devices: each sees only their own, and can't change the other's.
    expect((await call('GET', '/devices', { auth: theirs.auth })).data).toEqual([{ id: theirs.id, name: 'iPhone', subscribed: false, prayers: false, me: true }])
    expect((await call<{ id: string }[]>('GET', '/devices', { auth: mine.auth })).data.map((d) => d.id)).toEqual([mine.id])
    expect((await call('PUT', `/devices/${mine.id}`, { auth: theirs.auth, body: { name: 'Mine now' } })).status).toBe(404)
    expect((await call('DELETE', `/devices/${mine.id}`, { auth: theirs.auth })).status).toBe(404)
    expect(await rows('SELECT name FROM devices WHERE id = ?1', mine.id)).toEqual([{ name: 'iPhone' }])

    // Siri inbox: each secret link posts into its own user's Hub.
    const myCapture = await newLink(mine, '/capture-link')
    const theirCapture = await newLink(theirs, '/capture-link')
    expect(await (await post(theirCapture, { text: 'friend thing' })).text()).toBe('Added to Hub: friend thing')
    expect(await (await post(myCapture, { text: 'owner thing' })).text()).toBe('Added to Hub: owner thing')
    const texts = (items: { text: string }[]) => items.map((i) => i.text)
    expect(texts((await call<{ text: string }[]>('GET', '/inbox', { auth: theirs.auth })).data)).toEqual(['friend thing'])
    expect(texts((await call<{ text: string }[]>('GET', '/inbox', { auth: mine.auth })).data)).toEqual(['owner thing'])

    // Apple Pay
    const theirPay = await newLink(theirs, '/pay-link')
    const myPay = await newLink(mine, '/pay-link')
    expect(await (await post(theirPay, { merchant: 'Gym', amount: '£30' })).text()).toBe('Logged in Hub: £30 at Gym')
    expect(await (await post(myPay, { merchant: 'Pret', amount: '£4.20' })).text()).toBe('Logged in Hub: £4.20 at Pret')
    expect((await call<{ merchant: string }[]>('GET', '/payments', { auth: theirs.auth })).data.map((p) => p.merchant)).toEqual(['Gym'])
    expect((await call<{ merchant: string }[]>('GET', '/payments', { auth: mine.auth })).data.map((p) => p.merchant)).toEqual(['Pret'])

    // Apple Health
    const theirHealth = await newLink(theirs, '/health-link')
    const myHealth = await newLink(mine, '/health-link')
    expect(await (await post(theirHealth, { steps: 1234 })).text()).toBe('Saved in Hub: 1,234 steps')
    expect(await (await post(myHealth, { steps: 99 })).text()).toBe('Saved in Hub: 99 steps')
    expect((await call<{ steps: number }[]>('GET', '/health-days', { auth: theirs.auth })).data.map((d) => d.steps)).toEqual([1234])
    expect((await call<{ steps: number }[]>('GET', '/health-days', { auth: mine.auth })).data.map((d) => d.steps)).toEqual([99])

    // Everything is under u:<id>:, the owner's too; the shared part has only the links' index.
    for (const k of ['capture', 'inbox', 'pay-link', 'payments', 'health-link', 'health-days']) {
      expect(h.kv.has(userKey(h.ownerId, k)), k).toBe(true)
      expect(h.kv.has(userKey(h.friendId, k)), k).toBe(true)
      expect(h.kv.has(k), k).toBe(false)
    }
    expect([...h.kv.keys()].filter((k) => !k.startsWith('u:')).every((k) => k.startsWith('link:'))).toBe(true)
    expect(keysLike('link:').map((k) => h.kv.get(k)).sort()).toEqual([h.ownerId, h.ownerId, h.ownerId, h.friendId, h.friendId, h.friendId].sort())
  })

  it('has secret links that stop working when replaced or deleted, and never land with the owner', async () => {
    const theirs = await register(FRIEND)
    const first = await newLink(theirs, '/capture-link')
    const second = await newLink(theirs, '/capture-link')
    expect((await post(first, { text: 'x' })).status).toBe(401)
    expect((await post(second, { text: 'y' })).status).toBe(200)
    expect(keysLike('link:capture:')).toHaveLength(1)
    await call('DELETE', '/capture-link', { auth: theirs.auth })
    expect(keysLike('link:capture:')).toHaveLength(0)
    expect((await post(second, { text: 'z' })).status).toBe(401)

    // A link nobody has, even with the owner's old record still around, goes nowhere.
    h.kv.set('capture', JSON.stringify({ hash: 'x', createdAt: 1 }))
    expect((await post(`${ORIGIN}/capture/made-up-token`, { text: 'z' })).status).toBe(401)
    expect(h.kv.has('inbox')).toBe(false)
    expect(keysLike(userKey(h.ownerId, ''))).toEqual([])
  })
})

/* ---------- Sign-ins with other services ---------- */

describe('signing in with another service', () => {
  /** Each way in: what the app starts, how the provider sends the browser back, where it ends up, and the key it's saved under. */
  const FLOWS = [
    {
      name: 'Gmail',
      start: '/mail/google/start',
      back: (s: string) => `/mail/google/callback?state=${s}&code=c&scope=${encodeURIComponent(GMAIL_SCOPES)}`,
      scopes: GMAIL_SCOPES,
      done: '#/mail?link=google-connected',
      key: 'mail:google',
    },
    {
      name: 'Google Calendar',
      start: '/gcal/start',
      back: (s: string) => `/mail/google/callback?state=${s}&code=c&scope=${encodeURIComponent(CALENDAR_SCOPES)}`,
      scopes: CALENDAR_SCOPES,
      done: '#/calendar?gcal=connected',
      key: 'mail:google',
    },
    { name: 'Whoop', start: '/whoop/start', back: (s: string) => `/whoop/callback?state=${s}&code=c`, done: '#/health?tab=whoop&whoop=connected', key: 'whoop' },
    { name: 'bank link', start: '/bank/start', back: (s: string) => `/bank/callback?state=${s}&code=c`, done: '#/money?tab=import&bank=connected', key: 'bank' },
  ]
  /** Keys a finished sign-in would be saved under, anyone's. */
  const signInKeys = () => [...h.kv.keys()].filter((k) => /(^|:)(mail:|whoop$|bank$)/.test(k))

  it.each(FLOWS)('never puts the owner’s $name in someone else’s Hub when their link is passed on', async (f) => {
    const mine = await register(OWNER)
    const theirs = await register(FRIEND)
    h.googleScopes = f.scopes ?? GMAIL_SCOPES
    // The friend starts, and sends the owner the provider's page; the owner approves there and
    // comes back to their own Hub, which claims it.
    const state = await startSignIn(theirs, f.start)
    const { claim } = await comeBack(f.back(state))
    expect(claim).toMatch(/^[\w-]{22}$/)
    expect(await claimAs(mine, claim)).toEqual({ result: 'other' })
    expect(h.tokenCalls).toEqual([])
    expect(signInKeys()).toEqual([])
    // The friend can't claim it afterwards, nor with the state from the link they sent.
    expect(await claimAs(theirs, claim)).toEqual({ result: 'expired' })
    expect(await claimAs(theirs, state)).toEqual({ result: 'expired' })
    expect(signInKeys()).toEqual([])
    expect(keysLike('claim:')).toEqual([])
  })

  it.each(FLOWS)('finishes anyone’s own $name in their part of the store, the owner’s included', async (f) => {
    for (const [who, uid] of [
      [STRANGER, () => h.strangerId],
      [OWNER, () => h.ownerId],
    ] as const) {
      const d = await register(who)
      h.googleScopes = f.scopes ?? GMAIL_SCOPES
      const { claim } = await comeBack(f.back(await startSignIn(d, f.start)))
      expect(await claimAs(d, claim)).toEqual({ result: 'connected', hash: f.done })
      expect(stored(userKey(uid(), f.key))).not.toBeNull()
      expect(h.kv.has(f.key)).toBe(false)
    }
  })

  it('can’t be claimed by anyone when the state names no one (a sign-in started on the older server)', async () => {
    const mine = await register(OWNER)
    h.kv.set('mail-state:from-before', JSON.stringify({ returnTo: APP, p: 'google' }))
    const { claim } = await comeBack(`/mail/google/callback?state=from-before&code=c&scope=${encodeURIComponent(GMAIL_SCOPES)}`)
    expect(await claimAs(mine, claim)).toEqual({ result: 'other' })
    expect(h.tokenCalls).toEqual([])
  })

  it('remembers Whoop and Outlook for the half-hourly job, and forgets them on disconnect', async () => {
    const theirs = await register(FRIEND)
    const { claim } = await comeBack(`/whoop/callback?state=${await startSignIn(theirs, '/whoop/start')}&code=c`)
    await claimAs(theirs, claim)
    expect(await rows('SELECT uid, provider FROM connections')).toEqual([{ uid: h.friendId, provider: 'whoop' }])
    await call('DELETE', '/whoop', { auth: theirs.auth })
    expect(await rows('SELECT uid FROM connections')).toEqual([])
  })

  it.each(FLOWS)('sends the browser back from $name to the app only (or a tester’s own computer)', async (f) => {
    h.env = makeEnv({ ALLOWED_ORIGINS: `${ORIGIN},https://app.example,http://localhost:5173`, TESTER_SUBS_SHA256: h.friendId })
    const mine = await register(OWNER)
    const tester = await register(FRIEND)
    const stranger = await register(STRANGER)
    h.googleScopes = f.scopes ?? GMAIL_SCOPES
    const returnOf = async (d: TestDevice, asked: unknown) => {
      const state = await startSignIn(d, f.start, asked)
      return stored([...h.kv.keys()].find((k) => k.endsWith(`-state:${state}`))!).returnTo
    }
    for (const d of [mine, tester, stranger]) {
      expect(await returnOf(d, 'https://app.example/?from=home#/health')).toBe(APP)
      for (const elsewhere of ['https://app.example/other-page/', `${ORIGIN}/`, 'https://elsewhere.example/', 'http://localhost:5174/', 'javascript:alert(1)', 42, undefined]) {
        expect(await returnOf(d, elsewhere)).toBe(APP)
      }
    }
    // Only the owner and testers, working on Hub on their own computer, are sent back to localhost.
    expect(await returnOf(mine, 'http://localhost:5173/')).toBe('http://localhost:5173/')
    expect(await returnOf(tester, 'http://localhost:5173/')).toBe('http://localhost:5173/')
    expect(await returnOf(stranger, 'http://localhost:5173/')).toBe(APP)
  })

  it('forgets a sign-in nobody claims within minutes', async () => {
    const theirs = await register(FRIEND)
    const first = await comeBack(`/whoop/callback?state=${await startSignIn(theirs, '/whoop/start')}&code=c`)
    const second = await comeBack(`/whoop/callback?state=${await startSignIn(theirs, '/whoop/start')}&code=c`)
    expect(h.ttls.get(`claim:${first.claim}`)).toBe(CLAIM_TTL)
    expect(CLAIM_TTL).toBeLessThanOrEqual(10 * 60)
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + CLAIM_TTL * 1000 + 1000)
    expect(await claimAs(theirs, first.claim)).toEqual({ result: 'expired' })
    expect(h.tokenCalls).toEqual([])
    vi.spyOn(Date, 'now').mockReturnValue(now + CLAIM_TTL * 1000 - 5000)
    expect(await claimAs(theirs, second.claim)).toMatchObject({ result: 'connected' })
  })

  it('drops a sign-in that comes back to a Hub that isn’t signed in', async () => {
    const theirs = await register(FRIEND)
    const { claim } = await comeBack(`/whoop/callback?state=${await startSignIn(theirs, '/whoop/start')}&code=c`)
    expect((await call('POST', '/oauth/claim', { body: { code: claim } })).status).toBe(401)
    expect((await post(`${ORIGIN}/oauth/drop`, { code: claim })).status).toBe(200)
    expect(await claimAs(theirs, claim)).toEqual({ result: 'expired' })
    expect(h.tokenCalls).toEqual([])
  })

  it('sends a refusal straight back, with nothing to claim', async () => {
    const theirs = await register(FRIEND)
    const ws = await startSignIn(theirs, '/whoop/start')
    expect((await comeBack(`/whoop/callback?state=${ws}&error=access_denied`)).location).toBe(`${APP}#/health?tab=whoop&whoop=denied`)
    const ms = await startSignIn(theirs, '/mail/google/start')
    expect((await comeBack(`/mail/google/callback?state=${ms}&code=c&scope=openid`)).location).toBe(`${APP}#/mail?link=google-scopes`)
    expect(keysLike('claim:')).toEqual([])
    expect(await claimAs(theirs, 'made-up-code-made-up-code')).toEqual({ result: 'expired' })
    expect(await claimAs(theirs, '../whoop')).toEqual({ result: 'expired' })
  })
})
