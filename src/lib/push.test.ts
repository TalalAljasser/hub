import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

// A real Dexie database (in memory), a made-up server, and someone signed in.
vi.hoisted(() => vi.stubEnv('VITE_DEXIE_CLOUD_URL', ''))
import 'fake-indexeddb/auto'

import { db, getSetting } from '../db'
import { scheduleOnce, serverApi, turnOn, uploadReminders, type PushState } from './push'

vi.mock('../config', async (original) => ({
  ...(await original<object>()),
  SERVER_URL: 'https://server.test',
  VAPID_PUBLIC_KEY: 'BAAA',
}))
vi.mock('../db', async (original) => ({ ...(await original<object>()), SYNC_URL: 'https://sync.test' }))

const sent: { method: string; path: string; body?: Record<string, unknown> }[] = []
let online = true
let devices = 0

vi.stubGlobal('navigator', {
  onLine: true,
  language: 'en',
  userAgent: 'test',
  serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ endpoint: 'https://push.test/1' }) } }) },
})
vi.stubGlobal(
  'fetch',
  vi.fn(async (url: string, init?: RequestInit) => {
    if (!online) throw new TypeError('Failed to fetch')
    const path = url.replace('https://server.test', '')
    sent.push({ method: init?.method ?? 'GET', path, body: init?.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : undefined })
    if (path === '/devices' && init?.method === 'POST') return new Response(JSON.stringify({ id: `d${++devices}`, key: 'k' }))
    return new Response(JSON.stringify({ ok: true }))
  }),
)

afterAll(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const state = () => getSetting<Partial<PushState>>('push', {})
const registrations = () => sent.filter((s) => s.method === 'POST' && s.path === '/devices').length

beforeEach(async () => {
  await db.kv.clear()
  sent.length = 0
  online = true
  db.cloud = {
    currentUser: { value: { isLoggedIn: true, userId: 'u1', accessToken: 'token' } },
    syncState: { value: { phase: 'in-sync' } },
  } as unknown as typeof db.cloud
})

describe('registering this device', () => {
  it('happens once when several calls need it at the same time', async () => {
    await Promise.all([serverApi('/a'), serverApi('/b'), serverApi('/c'), serverApi('/d')])
    expect(registrations()).toBe(1)
    expect((await state()).deviceId).toBe(`d${devices}`)
  })
})

describe('one-off reminders', () => {
  it('are cancelled on the server once back online, when paused offline', async () => {
    await db.kv.put({ key: 'push', value: { on: true, prayers: true, deviceId: 'd9', deviceKey: 'k', userId: 'u1', endpoint: 'https://push.test/1' } })
    const reminder = { at: Date.now() + 60_000, title: 'Focus session done', body: '', url: '#/', tag: 'study' }
    expect(await scheduleOnce('study', reminder)).toBe(true)
    expect((await state()).onceUnsent).toBeUndefined()

    online = false
    expect(await scheduleOnce('study', null)).toBe(false)
    expect((await state()).onceUnsent).toBe(true)

    online = true
    sent.length = 0
    await uploadReminders()
    expect(sent.filter((s) => s.body && 'once' in s.body).map((s) => s.body)).toEqual([{ once: [] }])
    expect((await state()).onceUnsent).toBeUndefined()
  })
})

describe('turning reminders on again', () => {
  it('keeps prayer reminders off, and asks for the test in the app’s language', async () => {
    await db.kv.put({ key: 'push', value: { on: false, prayers: false } })
    await db.kv.put({ key: 'prayer', value: { lat: 24.7, lng: 46.7, place: 'Riyadh', method: 'ummAlQura', madhab: 'shafi' } })
    const sub = { endpoint: 'https://push.test/1', toJSON: () => ({ endpoint: 'https://push.test/1' }) }
    await turnOn({ pushManager: { subscribe: async () => sub } } as unknown as ServiceWorkerRegistration)
    expect(await state()).toMatchObject({ on: true, prayers: false })
    expect(sent.find((s) => s.path.endsWith('/test'))?.body).toEqual({ lang: 'en' })
  })
})
