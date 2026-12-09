import { describe, expect, it } from 'vitest'
import { FRIEND, OWNER, call, fakeBrowser, h, makeEnv, post, received, register, rows, stored, setUpServer } from '../test/harness'
import { sendDue } from './index'
import { migrate, resetMigration } from './migrate'
import { userKey } from './users'
import { MINUTE, sha256hex } from './util'

setUpServer()

const soon = () => (Math.floor(Date.now() / MINUTE) + 10) * MINUTE

/** The store as the server before this one left it: the owner's keys without a prefix, a friend's under u:<id>:. */
async function seedOldServer() {
  const phone = fakeBrowser('owner-old')
  const oldDevice = { id: 'old-iphone', keyHash: await sha256hex('old-key'), name: 'iPhone', createdAt: 1, sub: phone.sub, prayers: [{ at: soon(), title: 'Fajr', body: '', url: '#/', tag: 'p' }] }
  const macRecord = { id: 'old-mac', keyHash: await sha256hex('mac-key'), name: 'Mac', createdAt: 2, uid: h.ownerId }
  const friendDevice = { id: 'friend-phone', keyHash: await sha256hex('friend-key'), name: 'Pixel', createdAt: 3, uid: h.friendId, sub: fakeBrowser('friend').sub }
  const owner: Record<string, unknown> = {
    devices: { 'old-iphone': oldDevice },
    'device-ids': ['old-iphone', 'old-mac'],
    'device:old-iphone': oldDevice,
    'device:old-mac': macRecord,
    schedule: { hash: 'h', updatedAt: 1, items: [{ at: soon(), title: 'Owner essay', body: '', url: '#/', tag: 't' }] },
    inbox: [{ id: 'i1', text: 'call mum', at: 1 }],
    payments: [{ id: 'p1', merchant: 'Pret', amount: '£4.20', at: 1 }],
    'health-days': [{ id: 'h1', date: null, steps: 100, at: 1 }],
    'mail:google': { access: 'a', refresh: 'r', expiresAt: Date.now() + 3_600_000, email: 'owner@gmail.com', name: 'Owner' },
    whoop: { access: 'w', refresh: 'wr', expiresAt: Date.now() + 3_600_000 },
    capture: { hash: await sha256hex('owner-capture'), createdAt: 1 },
    'pay-link': { hash: await sha256hex('owner-pay'), createdAt: 1 },
  }
  const friend: Record<string, unknown> = {
    users: [h.friendId],
    [userKey(h.friendId, 'device-ids')]: ['friend-phone'],
    'device:friend-phone': friendDevice,
    [userKey(h.friendId, 'schedule')]: { hash: 'f', updatedAt: 1, items: [{ at: soon(), title: 'Friend gym', body: '', url: '#/', tag: 'g' }] },
    [userKey(h.friendId, 'mail:microsoft')]: { access: 'm', refresh: 'mr', expiresAt: Date.now() + 3_600_000, email: 'f@school.example' },
    [userKey(h.friendId, 'inbox')]: [{ id: 'fi', text: 'friend thing', at: 1 }],
  }
  for (const [k, v] of Object.entries({ ...owner, ...friend })) h.kv.set(k, JSON.stringify(v))
  return { owner, phone }
}

describe('moving the older store across', () => {
  it('keeps the owner’s devices, keys and links working, now under their own prefix', async () => {
    const { owner, phone } = await seedOldServer()
    const auth = 'Device old-iphone.old-key'

    expect((await call('GET', '/devices', { auth })).data).toEqual([
      { id: 'old-iphone', name: 'iPhone', subscribed: true, prayers: true, me: true },
      { id: 'old-mac', name: 'Mac', subscribed: false, prayers: false, me: false },
    ])
    expect((await call('GET', '/devices', { auth: 'Device old-mac.mac-key' })).status).toBe(200)
    expect((await call('GET', '/inbox', { auth })).data).toEqual(owner.inbox)
    expect((await call('GET', '/payments', { auth })).data).toEqual(owner.payments)
    expect((await call('GET', '/health-days', { auth })).data).toEqual(owner['health-days'])
    expect((await call('GET', '/mail/status', { auth })).data).toMatchObject({ google: { connected: true, email: 'owner@gmail.com' } })
    expect((await call('GET', '/capture-link', { auth })).data).toEqual({ exists: true, createdAt: 1 })
    // The owner's secret links keep working (they're in the index now).
    expect((await post('https://hub.example/capture/owner-capture', { text: 'buy milk' })).status).toBe(200)
    expect(stored(userKey(h.ownerId, 'inbox')).map((i: { text: string }) => i.text)).toEqual(['call mum', 'buy milk'])
    expect((await post('https://hub.example/pay/owner-pay', { merchant: 'Gym', amount: '£30' })).status).toBe(200)

    // Every key moved under the prefix; the old ones stay for 30 days, then expire.
    for (const k of ['inbox', 'payments', 'health-days', 'mail:google', 'whoop', 'capture', 'pay-link', 'schedule', 'device-ids']) {
      expect(h.kv.has(userKey(h.ownerId, k)), k).toBe(true)
      expect(h.ttls.get(k), k).toBe(30 * 86_400)
    }
    // Their reminders are in D1, and still go out.
    expect(await rows(`SELECT kind, title FROM reminders WHERE uid = ?1 ORDER BY kind`, h.ownerId)).toEqual([
      { kind: 'prayer', title: 'Fajr' },
      { kind: 'schedule', title: 'Owner essay' },
    ])
    expect(await sendDue(h.env, soon() + 5000)).toMatchObject({ sent: 3 })
    expect(received(phone).map((n) => n.title).sort()).toEqual(['Fajr', 'Owner essay'])
    // Whoop is on the half-hourly job's list.
    expect(await rows('SELECT uid, provider FROM connections ORDER BY provider')).toEqual([
      { uid: h.friendId, provider: 'microsoft' },
      { uid: h.ownerId, provider: 'whoop' },
    ])
  })

  it('moves other users’ devices and schedules too', async () => {
    await seedOldServer()
    expect((await call('GET', '/inbox', { auth: 'Device friend-phone.friend-key' })).data).toEqual([{ id: 'fi', text: 'friend thing', at: 1 }])
    expect(await rows(`SELECT title FROM reminders WHERE uid = ?1`, h.friendId)).toEqual([{ title: 'Friend gym' }])
    expect(await rows(`SELECT id, uid FROM devices WHERE id = 'friend-phone'`)).toEqual([{ id: 'friend-phone', uid: h.friendId }])
  })

  it('runs once, never overwrites anything newer, and is harmless to run again', async () => {
    await seedOldServer()
    // Something already under the new name (saved by this server) stays.
    h.kv.set(userKey(h.ownerId, 'inbox'), JSON.stringify([{ id: 'new', text: 'newer', at: 2 }]))
    await Promise.all([migrate(h.env), migrate(h.env)])
    expect(stored(userKey(h.ownerId, 'inbox'))).toEqual([{ id: 'new', text: 'newer', at: 2 }])
    expect((await rows('SELECT COUNT(*) AS n FROM devices'))[0]).toEqual({ n: 3 })
    expect((await rows('SELECT COUNT(*) AS n FROM reminders'))[0]).toEqual({ n: 3 })
    expect(await rows('SELECT key FROM meta')).toEqual([{ key: 'legacy-kv-v1' }])

    // After that, it only looks at D1's note that it's done.
    h.reads.length = 0
    h.kv.set('inbox', JSON.stringify([{ id: 'x', text: 'old server wrote this later', at: 3 }]))
    resetMigration()
    await migrate(h.env)
    expect(h.reads).toEqual([])
    expect(stored(userKey(h.ownerId, 'inbox'))).toEqual([{ id: 'new', text: 'newer', at: 2 }])
  })

  it('doesn’t give the owner’s keys to anyone when there’s no owner set', async () => {
    await seedOldServer()
    h.env = makeEnv({ OWNER_SUB_SHA256: undefined })
    await migrate(h.env)
    expect([...h.kv.keys()].filter((k) => k.startsWith(`u:${h.ownerId}`))).toEqual([])
    expect((await call('GET', '/inbox', { auth: 'Device old-iphone.old-key' })).status).toBe(401)
  })

  it('works on an empty store (a new server)', async () => {
    const d = await register(OWNER)
    expect((await call('GET', '/devices', { auth: d.auth })).status).toBe(200)
    expect(await rows('SELECT key FROM meta')).toEqual([{ key: 'legacy-kv-v1' }])
    // A second user's first request doesn't run it again.
    h.reads.length = 0
    await register(FRIEND)
    expect(h.reads.filter((k) => k === 'users' || k === 'devices')).toEqual([])
  })
})
