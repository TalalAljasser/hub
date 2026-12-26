import { describe, expect, it } from 'vitest'
import { FRIEND, OWNER, STRANGER, call, h, received, register, rows, subscribe, setUpServer } from '../test/harness'
import worker, { sendDue } from './index'
import { DUE_SQL, MAX_DEVICES, dueReminders, replaceReminders, tidy } from './devices'
import { DAY, MINUTE } from './util'

setUpServer()

const minuteFromNow = (n: number) => (Math.floor(Date.now() / MINUTE) + n) * MINUTE

describe('reminders in D1', () => {
  it('keeps a schedule only while one of the user’s devices has reminders on', async () => {
    const mac = await register(FRIEND, 'Mac')
    const at = minuteFromNow(30)
    // The Mac uploads before any device can get notifications: nothing is kept.
    expect((await call('PUT', '/schedule', { auth: mac.auth, body: { items: [{ at, title: 'Gym' }] } })).data).toEqual({ ok: true, count: 1, changed: false })
    expect(await rows('SELECT * FROM reminders')).toEqual([])

    const phone = await register(FRIEND, 'iPhone')
    await subscribe(phone, 'friend-phone')
    expect((await call('PUT', '/schedule', { auth: mac.auth, body: { items: [{ at, title: 'Gym' }] } })).data).toEqual({ ok: true, count: 1, changed: true })
    // Both devices upload the same list after a sync: the second changes nothing.
    expect((await call('PUT', '/schedule', { auth: phone.auth, body: { items: [{ at, title: 'Gym' }] } })).data).toEqual({ ok: true, count: 1, changed: false })
    expect(await rows('SELECT uid, device_id, kind, title FROM reminders')).toEqual([{ uid: h.friendId, device_id: '', kind: 'schedule', title: 'Gym' }])

    // Turning reminders off on the last device lets the schedule go.
    await call('PUT', `/devices/${phone.id}`, { auth: phone.auth, body: { sub: null } })
    expect(await rows('SELECT * FROM reminders')).toEqual([])
    expect(await rows('SELECT * FROM schedules')).toEqual([])
  })

  it('writes only what changed when a schedule is uploaded again', async () => {
    const at = minuteFromNow(60)
    const items = Array.from({ length: 900 }, (_, i) => ({ at: at + i * MINUTE, title: `Task ${i}`, body: 'ب'.repeat(300), url: '#/tasks', tag: `t${i}` }))
    expect(await replaceReminders(h.db, 'u1', '', 'schedule', items)).toEqual({ added: 900, removed: 0 })
    const changed = [...items.slice(1), { at, title: 'New', body: '', url: '#/', tag: 'n' }]
    changed[10] = { ...changed[10], title: 'Renamed' }
    expect(await replaceReminders(h.db, 'u1', '', 'schedule', changed)).toEqual({ added: 2, removed: 2 })
    expect((await rows('SELECT COUNT(*) AS n FROM reminders'))[0]).toEqual({ n: 900 })
    expect(await replaceReminders(h.db, 'u1', '', 'schedule', [])).toEqual({ added: 0, removed: 900 })
  })

  it('keeps each device’s prayer times and one-offs its own', async () => {
    const phone = await register(FRIEND, 'iPhone')
    const mac = await register(FRIEND, 'Mac')
    const phoneBrowser = await subscribe(phone, 'phone')
    const macBrowser = await subscribe(mac, 'mac')
    const at = minuteFromNow(5)
    await call('PUT', `/devices/${phone.id}`, { auth: phone.auth, body: { prayers: [{ at, title: 'Fajr' }], once: [{ at, title: 'Focus done' }] } })
    await call('PUT', '/schedule', { auth: mac.auth, body: { items: [{ at, title: 'Essay' }] } })
    expect((await call<{ name: string; prayers: boolean }[]>('GET', '/devices', { auth: mac.auth })).data.map((d) => [d.name, d.prayers])).toEqual([
      ['iPhone', true],
      ['Mac', false],
    ])

    expect(await sendDue(h.env, at + 5000)).toEqual({ sent: 4, failed: 0 })
    expect(received(phoneBrowser).map((n) => n.title).sort()).toEqual(['Essay', 'Fajr', 'Focus done'])
    expect(received(macBrowser).map((n) => n.title)).toEqual(['Essay'])
    // The next minute: nothing again.
    expect(await sendDue(h.env, at + MINUTE + 5000)).toEqual({ sent: 0, failed: 0 })

    // Prayer times off: gone from D1 too.
    await call('PUT', `/devices/${phone.id}`, { auth: phone.auth, body: { prayers: null } })
    expect(await rows(`SELECT title FROM reminders WHERE kind = 'prayer'`)).toEqual([])
  })

  it('sends each user’s reminders to their own devices only', async () => {
    const mine = await register(OWNER)
    const theirs = await register(STRANGER)
    const myPhone = await subscribe(mine, 'owner-phone')
    const theirPhone = await subscribe(theirs, 'stranger-phone')
    const at = minuteFromNow(5)
    await call('PUT', '/schedule', { auth: mine.auth, body: { items: [{ at, title: 'Owner essay' }] } })
    await call('PUT', '/schedule', { auth: theirs.auth, body: { items: [{ at, title: 'Their gym' }] } })
    expect(await sendDue(h.env, at + 5000)).toEqual({ sent: 2, failed: 0 })
    expect(received(myPhone).map((n) => n.title)).toEqual(['Owner essay'])
    expect(received(theirPhone).map((n) => n.title)).toEqual(['Their gym'])
  })

  it('stops sending to a phone that’s gone, without touching anyone else’s', async () => {
    const mine = await register(OWNER)
    const theirs = await register(FRIEND)
    const myPhone = await subscribe(mine, 'owner-phone')
    const theirPhone = await subscribe(theirs, 'friend-phone')
    const at = minuteFromNow(5)
    await call('PUT', '/schedule', { auth: mine.auth, body: { items: [{ at, title: 'A' }] } })
    await call('PUT', '/schedule', { auth: theirs.auth, body: { items: [{ at, title: 'B' }] } })
    h.pushStatus.set(theirPhone.sub.endpoint, 410)
    expect(await sendDue(h.env, at + 5000)).toEqual({ sent: 1, failed: 0 })
    expect(await rows('SELECT id, sub IS NOT NULL AS on_ FROM devices ORDER BY created_at')).toEqual([
      { id: mine.id, on_: 1 },
      { id: theirs.id, on_: 0 },
    ])
    expect(received(myPhone)).toHaveLength(1)
  })

  it('has the cron read only what’s due, however much is stored', async () => {
    const d = await register(FRIEND)
    await subscribe(d, 'phone')
    const at = minuteFromNow(5)
    const items = Array.from({ length: 1000 }, (_, i) => ({ at: at + (i + 1) * MINUTE, title: `Later ${i}` }))
    await call('PUT', '/schedule', { auth: d.auth, body: { items: [{ at, title: 'Now' }, ...items] } })
    const due = await dueReminders(h.db, at - MINUTE, at)
    expect(due.map((r) => r.title)).toEqual(['Now'])
    // It goes through the index on the time, reading only the rows due (and the user's devices).
    const res = await h.db.prepare(DUE_SQL).bind(at - MINUTE, at).all()
    expect(Number(res.meta.rows_read)).toBeLessThan(10)
    const plan = await rows<{ detail: string }>(`EXPLAIN QUERY PLAN ${DUE_SQL}`, at - MINUTE, at)
    expect(plan.map((p) => p.detail).join(' ')).toContain('reminders_at')
  })

  it('lets go of the oldest device without reminders once a user has too many', async () => {
    const first = await register(FRIEND, 'First')
    for (let i = 1; i < MAX_DEVICES; i++) await register(FRIEND, `D${i}`)
    expect((await rows('SELECT COUNT(*) AS n FROM devices'))[0]).toEqual({ n: MAX_DEVICES })
    await register(FRIEND, 'Newest')
    expect((await rows('SELECT COUNT(*) AS n FROM devices'))[0]).toEqual({ n: MAX_DEVICES })
    expect(await rows('SELECT id FROM devices WHERE id = ?1', first.id)).toEqual([])
  })

  it('tidies away what’s long past', async () => {
    await replaceReminders(h.db, 'u1', '', 'schedule', [
      { at: Date.now() - 2 * DAY, title: 'Old', body: '', url: '#/', tag: '' },
      { at: Date.now() + DAY, title: 'Soon', body: '', url: '#/', tag: '' },
    ])
    await h.db.prepare(`INSERT INTO rate (key, slot, n) VALUES ('m:device:x', 1, 1)`).run()
    await h.db.prepare(`INSERT INTO ai_daily (uid, day, used) VALUES ('u1', '2020-01-01', 3)`).run()
    await tidy(h.db, Date.now())
    expect(await rows('SELECT title FROM reminders')).toEqual([{ title: 'Soon' }])
    expect(await rows('SELECT * FROM rate')).toEqual([])
    expect(await rows('SELECT * FROM ai_daily')).toEqual([])
  })

  it('runs the cron from the scheduled handler', async () => {
    const d = await register(FRIEND)
    const phone = await subscribe(d, 'phone')
    const at = minuteFromNow(5)
    await call('PUT', '/schedule', { auth: d.auth, body: { items: [{ at, title: 'Now' }] } })
    const waits: Promise<unknown>[] = []
    await worker.scheduled({ scheduledTime: at + 3000 }, h.env, { waitUntil: (p) => void waits.push(p) })
    await Promise.all(waits)
    expect(received(phone).map((n) => n.title)).toEqual(['Now'])
  })

  it('sends the test notification in the app’s language (English for older apps)', async () => {
    const d = await register(OWNER)
    const browser = await subscribe(d, 'lang')
    for (const body of [undefined, { lang: 'ar' }, { lang: 'xx' }]) {
      expect((await call('POST', `/devices/${d.id}/test`, { auth: d.auth, body })).status).toBe(200)
    }
    expect(received(browser).map((p) => p.title)).toEqual(['Reminders are on', 'التذكيرات مفعّلة', 'Reminders are on'])
  })
})
