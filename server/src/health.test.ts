import { describe, expect, it } from 'vitest'
import { MAX_QUEUE, ackHealthDays, addToQueue, getHealthDays, healthPost, newHealthLink, readDate, readHealthPost, readHours, readNumber, type HealthEntry } from './health'
import { HttpError, type Env } from './util'

const now = Date.UTC(2026, 11, 9, 21, 30)

function fail(fn: () => unknown): string {
  try {
    fn()
  } catch (e) {
    expect(e).toBeInstanceOf(HttpError)
    expect((e as HttpError).status).toBe(400)
    return (e as HttpError).message
  }
  throw new Error('expected it to fail')
}

describe('readNumber', () => {
  it('reads what a Shortcut might send', () => {
    expect(readNumber(8234)).toBe(8234)
    expect(readNumber('8234')).toBe(8234)
    expect(readNumber('8,234 steps')).toBe(8234)
    expect(readNumber('8 234')).toBe(8234)
    expect(readNumber('8.234', true)).toBe(8234)
    expect(readNumber('412.345 kcal')).toBe(412.345)
    expect(readNumber('72,5 kg')).toBe(72.5)
    expect(readNumber('1.234,5')).toBe(1234.5)
    expect(readNumber('1,234.5')).toBe(1234.5)
    expect(readNumber('71.2 kg.')).toBe(71.2)
    expect(readNumber('165 lb')).toBeCloseTo(74.84, 2)
    // A phone set to Arabic
    expect(readNumber('٨٬٢٣٤ خطوة')).toBe(8234)
    expect(readNumber('٧٢٫٥')).toBe(72.5)
    expect(readNumber('۸۲۳۴')).toBe(8234)
  })

  it('tells blank apart from nonsense', () => {
    expect(readNumber('')).toBeNull()
    expect(readNumber(null)).toBeNull()
    expect(readNumber(undefined)).toBeNull()
    expect(readNumber('lots')).toBeNaN()
    expect(readNumber(true)).toBeNaN()
    expect(readNumber({})).toBeNaN()
    expect(readNumber(Infinity)).toBeNaN()
  })
})

describe('readHours', () => {
  it('reads hours in the usual ways', () => {
    expect(readHours(7.5)).toBe(7.5)
    expect(readHours('7.5')).toBe(7.5)
    expect(readHours('7:30')).toBe(7.5)
    expect(readHours('7:30:36')).toBeCloseTo(7.51)
    expect(readHours('7 h 30 m')).toBe(7.5)
    expect(readHours('7 hr 15 min')).toBe(7.25)
    expect(readHours('7 hours, 45 minutes')).toBe(7.75)
    expect(readHours('450 min')).toBe(7.5)
    expect(readHours('٧:٣٠')).toBe(7.5)
    expect(readHours('٧ س ٣٠ د')).toBe(7.5)
    expect(readHours('7 ساعات و15 دقيقة')).toBe(7.25)
    expect(readHours('٤٥٠ دقيقة')).toBe(7.5)
    expect(readHours('ساعة و٣٠ دقيقة')).toBe(1.5)
    expect(readHours('ساعتان و١٥ دقيقة')).toBe(2.25)
    expect(readHours('an hour and 5 minutes')).toBeNaN()
    expect(readHours('')).toBeNull()
  })
})

describe('readDate', () => {
  it('takes yyyy-MM-dd or an ISO time, near today', () => {
    expect(readDate('2026-12-09', now)).toBe('2026-12-09')
    expect(readDate('٢٠٢٦-١٢-٠٩', now)).toBe('2026-12-09')
    expect(readDate('2026-12-08T23:10:00+00:00', now)).toBe('2026-12-08')
    expect(readDate(undefined, now)).toBeNull()
    expect(readDate('', now)).toBeNull()
  })

  it('refuses dates that don’t exist or are far off', () => {
    expect(fail(() => readDate('9 Dec', now))).toMatch(/2026-12-09/)
    expect(fail(() => readDate('2026-02-30', now))).toMatch(/doesn’t exist/)
    expect(fail(() => readDate('2020-01-01', now))).toMatch(/too far/)
    expect(fail(() => readDate('2027-01-01', now))).toMatch(/too far/)
    expect(fail(() => readDate(20261209, now))).toMatch(/look like/)
  })
})

describe('readHealthPost', () => {
  it('reads the fields, whatever they’re called', () => {
    expect(readHealthPost({ date: '2026-12-09', Steps: '8,234', 'Active Energy': '412.6 kcal', weight: '71.25 kg', restingHeartRate: 54, sleep: '7:15' }, now, 'id1')).toEqual({
      id: 'id1',
      date: '2026-12-09',
      steps: 8234,
      activeKcal: 413,
      weightKg: 71.25,
      restingHr: 54,
      sleepHours: 7.25,
      at: now,
    })
  })

  it('adds up lists of samples (and averages heart rate, takes the last weight)', () => {
    const e = readHealthPost({ steps: ['1,000', 2500, '300 steps'], restingHr: [50, 56], weightKg: ['71', '70.6'], sleepHours: ['3:00', '4:30'] }, now, 'x')
    expect(e).toMatchObject({ steps: 3800, restingHr: 53, weightKg: 70.6, sleepHours: 7.5, date: null })
  })

  it('leaves out blanks but refuses nonsense and numbers out of range', () => {
    expect(readHealthPost({ steps: 100, weight: '' }, now, 'x').weightKg).toBeUndefined()
    expect(fail(() => readHealthPost({ steps: 'lots' }, now, 'x'))).toBe('Couldn’t read steps as a number.')
    expect(fail(() => readHealthPost({ steps: -5 }, now, 'x'))).toBe('Steps should be between 0 and 200000.')
    expect(fail(() => readHealthPost({ weightKg: 900 }, now, 'x'))).toBe('Weight should be between 20 and 400.')
    expect(fail(() => readHealthPost({ restingHr: 5 }, now, 'x'))).toMatch(/Resting heart rate/)
    expect(fail(() => readHealthPost({ sleepHours: 30 }, now, 'x'))).toMatch(/Sleep should be/)
    expect(fail(() => readHealthPost({ steps: [1, 'x'] }, now, 'x'))).toMatch(/steps/)
  })

  it('needs at least one number', () => {
    expect(fail(() => readHealthPost({}, now, 'x'))).toMatch(/Nothing to log/)
    expect(fail(() => readHealthPost({ date: '2026-12-09', mood: 'great' }, now, 'x'))).toMatch(/Nothing to log/)
  })
})

describe('addToQueue', () => {
  const e = (id: string, date: string | null, at: number, over: Partial<HealthEntry> = {}): HealthEntry => ({ id, date, at, ...over })

  it('merges a second post for the same day under a new id', () => {
    const q = addToQueue([e('a', '2026-12-09', 1, { steps: 100, weightKg: 70 })], e('b', '2026-12-09', 2, { steps: 900 }))
    expect(q).toEqual([{ id: 'b', date: '2026-12-09', at: 2, steps: 900, weightKg: 70 }])
  })

  it('keeps undated posts separate and caps the list', () => {
    let q: HealthEntry[] = []
    for (let i = 0; i < MAX_QUEUE + 5; i++) q = addToQueue(q, e(`n${i}`, null, i, { steps: i }))
    expect(q).toHaveLength(MAX_QUEUE)
    expect(q[0].id).toBe('n5')
  })
})

/* ---------- The routes, with an in-memory KV ---------- */

function memoryEnv(): Env {
  const store = new Map<string, string>()
  return {
    HUB: {
      get: async (k: string) => store.get(k) ?? null,
      put: async (k: string, v: string) => void store.set(k, v),
      delete: async (k: string) => void store.delete(k),
    },
  } as unknown as Env
}

describe('the Apple Health link', () => {
  it('takes posts with the right key, queues them, and forgets them once acknowledged', async () => {
    const env = memoryEnv()
    const { url } = (await (await newHealthLink(env, 'https://hub.example')).json()) as { url: string }
    expect(url).toMatch(/^https:\/\/hub\.example\/apple-health\?key=[\w-]+$/)

    const res = await healthPost(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ steps: '8,234', weightKg: 71.2 }) }), env)
    expect(await res.text()).toBe('Saved in Hub: 8,234 steps, 71.2 kg')

    const days = (await (await getHealthDays(env)).json()) as HealthEntry[]
    expect(days).toHaveLength(1)
    expect(days[0]).toMatchObject({ steps: 8234, weightKg: 71.2, date: null })

    await ackHealthDays(env, { ids: [days[0].id] })
    expect(await (await getHealthDays(env)).json()).toEqual([])
  })

  it('refuses a wrong or missing key, and bad bodies', async () => {
    const env = memoryEnv()
    await newHealthLink(env, 'https://hub.example')
    await expect(healthPost(new Request('https://hub.example/apple-health?key=nope', { method: 'POST', body: '{"steps":1}' }), env)).rejects.toMatchObject({ status: 401 })
    await expect(healthPost(new Request('https://hub.example/apple-health', { method: 'POST', body: '{"steps":1}' }), env)).rejects.toMatchObject({ status: 401 })
    const { url } = (await (await newHealthLink(env, 'https://hub.example')).json()) as { url: string }
    await expect(healthPost(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{nope' }), env)).rejects.toMatchObject({ status: 400 })
    await expect(healthPost(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '[1,2]' }), env)).rejects.toMatchObject({ status: 400 })
    await expect(healthPost(new Request(url, { method: 'POST', body: 'x'.repeat(20_000) }), env)).rejects.toMatchObject({ status: 413 })
  })

  it('takes fields in the query too', async () => {
    const env = memoryEnv()
    const { url } = (await (await newHealthLink(env, 'https://hub.example')).json()) as { url: string }
    const today = new Date().toISOString().slice(0, 10)
    const res = await healthPost(new Request(`${url}&steps=5000&date=${today}`), env)
    expect(res.status).toBe(200)
    expect(((await (await getHealthDays(env)).json()) as HealthEntry[])[0]).toMatchObject({ steps: 5000, date: today })
  })
})
