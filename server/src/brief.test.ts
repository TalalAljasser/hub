import { describe, expect, it } from 'vitest'
import { OWNER, STRANGER, call, h, makeEnv, received, register, rows, subscribe, setUpServer, type TestDevice } from '../test/harness'
import { sendBriefs } from './brief'
import { HOUR, MINUTE } from './util'

setUpServer()

const ANSWER = { lines: ['Essay due at 5.', 'Gym at 7.'], actions: [{ label: 'Plan my day', action: 'plan_day', task: null }] }
const at = () => (Math.floor(Date.now() / MINUTE) + 30) * MINUTE
const upload = (d: TestDevice, when: number, extra: Record<string, unknown> = {}) =>
  call('PUT', '/brief', { auth: d.auth, body: { at: when, lang: 'en', locale: 'en-GB', data: { today: 'Tasks: t1 essay due 17:00', links: [{ id: 'tasks', what: 'the to-do list' }] }, ...extra } })

describe('the morning brief as a notification', () => {
  it('is written at the chosen time and sent to the user’s devices, once', async () => {
    const d = await register(STRANGER)
    const phone = await subscribe(d, 'phone')
    const when = at()
    expect((await upload(d, when)).data).toEqual({ ok: true, at: when })
    h.claudeReply = () => ({ text: JSON.stringify(ANSWER) })

    expect(await sendBriefs(h.env, when - MINUTE)).toEqual({ sent: 0, skipped: 0 })
    expect(await sendBriefs(h.env, when + 2000)).toEqual({ sent: 1, skipped: 0 })
    expect(received(phone)).toEqual([{ title: 'Your morning', body: 'Essay due at 5.\nGym at 7.', url: '#/', tag: 'hub-brief' }])
    expect(h.claude[0].model).toBe('claude-haiku-5-5')
    expect(h.claude[0].messages[0].content[0].text).toContain('tasks: the to-do list')
    // Not again, and the app gets the same brief to show.
    expect(await sendBriefs(h.env, when + MINUTE)).toEqual({ sent: 0, skipped: 0 })
    expect((await call('GET', '/brief', { auth: d.auth })).data).toEqual({ next: null, brief: { at: when, ...ANSWER } })
    // The snapshot isn't kept once it's written.
    expect(await rows('SELECT input FROM briefs')).toEqual([{ input: null }])
    // Uploading the same time again doesn't send it twice.
    await upload(d, when)
    expect(await sendBriefs(h.env, when + 2 * MINUTE)).toEqual({ sent: 0, skipped: 0 })
    // It counted towards the day.
    expect((await call('GET', '/status', { auth: d.auth })).data).toMatchObject({ allowance: { used: 1 } })
  })

  it('writes in the user’s language', async () => {
    const d = await register(STRANGER)
    const phone = await subscribe(d, 'phone')
    const when = at()
    await upload(d, when, { lang: 'ar', locale: 'ar' })
    h.claudeReply = () => ({ text: JSON.stringify({ lines: ['لديك مقال اليوم.'], actions: [] }) })
    await sendBriefs(h.env, when)
    expect(h.claude[0].system).toContain('Modern Standard Arabic')
    expect(received(phone)[0]).toMatchObject({ title: 'صباحك', body: 'لديك مقال اليوم.' })
  })

  it('isn’t written when there’s nowhere to send it, or the day’s allowance is used up', async () => {
    const d = await register(STRANGER)
    const when = at()
    await upload(d, when)
    expect(await sendBriefs(h.env, when)).toEqual({ sent: 0, skipped: 1 })
    expect(h.claude).toEqual([])

    h.env = makeEnv({ AI_DAILY_LIMIT: '0' })
    await subscribe(d, 'phone')
    await upload(d, when + HOUR)
    expect(await sendBriefs(h.env, when + HOUR)).toEqual({ sent: 0, skipped: 1 })
    expect(h.claude).toEqual([])
    expect(await rows('SELECT state FROM briefs')).toEqual([{ state: 'skipped' }])
  })

  it('is skipped when it’s hours late, and stops when turned off', async () => {
    const d = await register(STRANGER)
    await subscribe(d, 'phone')
    const when = at()
    await upload(d, when)
    expect(await sendBriefs(h.env, when + 4 * HOUR)).toEqual({ sent: 0, skipped: 0 })
    expect(await rows('SELECT state FROM briefs')).toEqual([{ state: 'skipped' }])
    await upload(d, at() + HOUR)
    await call('DELETE', '/brief', { auth: d.auth })
    expect(await sendBriefs(h.env, at() + 2 * HOUR)).toEqual({ sent: 0, skipped: 0 })
    expect(h.claude).toEqual([])
  })

  it('takes only a time within the next day and a half, and data the brief takes', async () => {
    const d = await register(STRANGER)
    expect((await upload(d, Date.now() - HOUR)).status).toBe(400)
    expect((await upload(d, Date.now() + 48 * HOUR)).status).toBe(400)
    expect((await upload(d, at(), { data: { today: 'x'.repeat(30_000) } })).status).toBe(413)
    expect((await upload(d, at(), { data: {} })).status).toBe(400)
  })

  it('uses Opus for the owner', async () => {
    const mine = await register(OWNER)
    await subscribe(mine, 'owner-phone')
    await upload(mine, at())
    h.claudeReply = () => ({ text: JSON.stringify(ANSWER) })
    await sendBriefs(h.env, at())
    expect(h.claude[0].model).toBe('claude-opus-5-5')
  })
})
