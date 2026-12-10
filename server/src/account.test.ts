import { describe, expect, it } from 'vitest'
import { FRIEND, GMAIL_SCOPES, OWNER, STRANGER, USER_KEY, call, claimAs, comeBack, h, makeEnv, newLink, post, register, rows, signInToken, startSignIn, subscribe, setUpServer } from '../test/harness'
import { userKey } from './users'
import { MINUTE } from './util'

setUpServer()

const deleteAccount = (sub: string, auth = `Bearer ${signInToken(sub)}`) => call<{ ok: boolean; sync: string }>('POST', '/account/delete', { auth })

/** Someone who has used everything: devices, reminders, links, connections, AI and the brief. */
async function busyUser(sub: string) {
  const phone = await register(sub, 'iPhone')
  const mac = await register(sub, 'Mac')
  await subscribe(phone, `${sub}-phone`)
  const at = (Math.floor(Date.now() / MINUTE) + 30) * MINUTE
  await call('PUT', '/schedule', { auth: phone.auth, body: { items: [{ at, title: 'Essay' }] } })
  await call('PUT', `/devices/${phone.id}`, { auth: phone.auth, body: { prayers: [{ at, title: 'Fajr' }] } })
  const links = { capture: await newLink(phone, '/capture-link'), pay: await newLink(phone, '/pay-link'), health: await newLink(phone, '/health-link') }
  await post(links.capture, { text: 'thing' })
  h.googleEmail = `${sub}@gmail.com`
  const { claim } = await comeBack(`/mail/google/callback?state=${await startSignIn(phone, '/mail/google/start')}&code=c&scope=${encodeURIComponent(GMAIL_SCOPES)}`)
  await claimAs(phone, claim)
  const w = await comeBack(`/whoop/callback?state=${await startSignIn(phone, '/whoop/start')}&code=c`)
  await claimAs(phone, w.claim)
  await call('PUT', '/ai/key', { auth: phone.auth, body: { key: USER_KEY } })
  await call('POST', '/ai/run', { auth: mac.auth, body: { v: 2, feature: 'triage', data: { emails: 'x' } } })
  await call('PUT', '/brief', { auth: phone.auth, body: { at: Date.now() + 3_600_000, lang: 'en', locale: 'en-GB', data: { today: 'A day.' } } })
  return { phone, mac, links }
}

const TABLES = ['devices', 'reminders', 'schedules', 'briefs', 'accounts', 'ai_keys', 'connections']

describe('deleting an account', () => {
  it('deletes everything the server has for them, then their Dexie Cloud account, and nobody else’s', async () => {
    const theirs = await busyUser(STRANGER)
    const friend = await busyUser(FRIEND)
    for (const t of TABLES) expect((await rows(`SELECT uid FROM ${t} WHERE uid = ?1`, h.strangerId)).length, t).toBeGreaterThan(0)

    expect(await deleteAccount(STRANGER)).toEqual({ status: 200, data: { ok: true, sync: 'deleted' }, text: expect.any(String) })

    // D1: nothing of theirs left.
    for (const t of TABLES) expect(await rows(`SELECT uid FROM ${t} WHERE uid = ?1`, h.strangerId), t).toEqual([])
    expect(await rows(`SELECT key FROM rate WHERE key LIKE ?1`, `%${theirs.mac.id}`)).toEqual([])
    // KV: nothing under their prefix, and their links' index entries are gone.
    expect([...h.kv.keys()].filter((k) => k.startsWith(`u:${h.strangerId}:`))).toEqual([])
    expect([...h.kv.entries()].filter(([, v]) => v === h.strangerId)).toEqual([])
    // Their links stop working; their devices are signed out.
    for (const link of Object.values(theirs.links)) expect((await post(link, { text: 'x', steps: 1, merchant: 'x', amount: '1' })).status).toBe(401)
    expect((await call('GET', '/devices', { auth: theirs.phone.auth })).status).toBe(401)
    // Access handed back to Google and Whoop.
    expect(h.revoked).toEqual(expect.arrayContaining(['google', 'whoop']))
    // Dexie Cloud: signed in as the server's client, then the user deleted by their own id.
    expect(h.dexieAdmin).toEqual(['token client_credentials client-id', `DELETE /users/${STRANGER}`])

    // The friend still has everything.
    for (const t of TABLES) expect((await rows(`SELECT uid FROM ${t} WHERE uid = ?1`, h.friendId)).length, t).toBeGreaterThan(0)
    expect((await call('GET', '/inbox', { auth: friend.phone.auth })).data).toHaveLength(1)
    expect((await post(friend.links.capture, { text: 'still works' })).status).toBe(200)
  })

  it('needs a fresh sign-in token, not a device key', async () => {
    const theirs = await register(STRANGER)
    expect((await deleteAccount(STRANGER, theirs.auth)).status).toBe(401)
    expect((await deleteAccount(STRANGER, 'Bearer nonsense')).status).toBe(401)
    expect(await rows('SELECT id FROM devices')).toHaveLength(1)
    expect(h.dexieAdmin).toEqual([])
  })

  it('says when it couldn’t delete the Dexie Cloud account, so the app can', async () => {
    h.env = makeEnv({ DEXIE_CLIENT_ID: undefined, DEXIE_CLIENT_SECRET: undefined })
    await register(STRANGER)
    expect((await deleteAccount(STRANGER)).data).toEqual({ ok: true, sync: 'not-configured' })
    expect(await rows('SELECT id FROM devices')).toEqual([])
  })

  it('deletes the owner’s keys from before the prefix too', async () => {
    h.kv.set('inbox', JSON.stringify([{ id: 'old', text: 'x', at: 1 }]))
    h.kv.set('whoop', JSON.stringify({ access: 'w', refresh: 'r', expiresAt: Date.now() + 3_600_000 }))
    const mine = await register(OWNER)
    expect(h.kv.has(userKey(h.ownerId, 'inbox'))).toBe(true)
    expect(h.kv.has('inbox')).toBe(true)
    await deleteAccount(OWNER)
    expect(h.kv.has('inbox')).toBe(false)
    expect(h.kv.has('whoop')).toBe(false)
    expect([...h.kv.keys()].filter((k) => k.startsWith(`u:${h.ownerId}:`))).toEqual([])
    expect((await call('GET', '/devices', { auth: mine.auth })).status).toBe(401)
  })

  it('can be run twice', async () => {
    await busyUser(STRANGER)
    expect((await deleteAccount(STRANGER)).status).toBe(200)
    expect((await deleteAccount(STRANGER)).status).toBe(200)
  })
})
