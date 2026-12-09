/**
 * Runs the app's reminder code against a local reminder server, with a stand-in
 * device and push service. Only runs when asked to:
 *   (cd server && npx wrangler d1 migrations apply hub --local && npx wrangler dev --test-scheduled)   # in another terminal
 *   HUB_PUSH_TEST_URL=http://127.0.0.1:8787 HUB_PUSH_TEST_TOKEN=<a sign-in token> HUB_PUSH_TEST_VAPID=<public key> \
 *     npx vitest run server/test/app.integration.test.ts
 */
import { createECDH, randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
// @ts-expect-error no types
import ece from 'http_ece'

const URL_ = process.env.HUB_PUSH_TEST_URL
const TOKEN = process.env.HUB_PUSH_TEST_TOKEN

// ---- Stand-ins for the database and the browser ----
const kv = new Map<string, unknown>()
const data = {
  tasks: [{ id: 't1', title: 'Essay', due: '2099-01-01', dueTime: '17:00', priority: 0, done: 0, createdAt: 0, updatedAt: 0 }],
  events: [] as unknown[],
  lists: [] as unknown[],
}
const user = { isLoggedIn: true, accessToken: TOKEN, accessTokenExpiration: new Date(Date.now() + 30 * 60_000) }
vi.mock('../../src/db', () => ({
  SYNC_URL: 'https://example.dexie.cloud',
  getSetting: async (k: string, fallback: unknown) => (kv.has(k) ? kv.get(k) : fallback),
  setSetting: async (k: string, v: unknown) => void kv.set(k, structuredClone(v)),
  db: {
    cloud: { currentUser: { value: user }, syncState: { value: { phase: 'in-sync' } }, sync: async () => {} },
    transaction: (_m: string, _t: unknown, fn: () => unknown) => fn(),
    kv: {},
    table: () => ({ toArray: async () => [user] }),
    tasks: { where: () => ({ equals: () => ({ toArray: async () => data.tasks }) }), toArray: async () => data.tasks },
    events: { toArray: async () => data.events },
    lists: { toArray: async () => data.lists },
  },
}))

const browser = createECDH('prime256v1')
browser.generateKeys()
const auth = randomBytes(16)
const received: { title: string; body: string; url: string }[] = []
let pushServer: Server
let subscribed: object | null = null
const fakeSub = {
  endpoint: 'http://127.0.0.1:9912/push/device1',
  options: { applicationServerKey: null as ArrayBuffer | null },
  toJSON: () => ({ endpoint: fakeSub.endpoint, keys: { p256dh: browser.getPublicKey('base64url'), auth: auth.toString('base64url') } }),
  unsubscribe: async () => {
    subscribed = null
    return true
  },
}
const reg = {
  pushManager: {
    getSubscription: async () => subscribed,
    subscribe: async (o: { applicationServerKey: Uint8Array }) => {
      fakeSub.options.applicationServerKey = o.applicationServerKey.buffer as ArrayBuffer
      subscribed = fakeSub
      return fakeSub
    },
  },
}

describe.skipIf(!URL_ || !TOKEN)('reminders against a local server', () => {
  let push: typeof import('../../src/lib/push')

  beforeAll(async () => {
    vi.stubEnv('VITE_PUSH_URL', URL_!)
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', process.env.HUB_PUSH_TEST_VAPID ?? '')
    vi.stubGlobal('navigator', { onLine: true, userAgent: 'iPhone', maxTouchPoints: 5, serviceWorker: { ready: Promise.resolve(reg), getRegistration: async () => reg } })
    vi.stubGlobal('Notification', { permission: 'default', requestPermission: async () => 'granted' })
    pushServer = createServer((req, res) => {
      const chunks: Buffer[] = []
      req.on('data', (c: Buffer) => chunks.push(c))
      req.on('end', () => {
        const plain = ece.decrypt(Buffer.concat(chunks), { version: 'aes128gcm', privateKey: browser, authSecret: auth.toString('base64url') })
        received.push(JSON.parse(plain.toString()))
        res.writeHead(201).end()
      })
    })
    await new Promise<void>((r) => pushServer.listen(9912, '127.0.0.1', r))
    push = await import('../../src/lib/push')
  })

  afterAll(async () => {
    await push?.turnOff().catch(() => {})
    const st = kv.get('push') as { deviceId?: string; deviceKey?: string } | undefined
    if (st?.deviceId) await fetch(`${URL_}/devices/${st.deviceId}`, { method: 'DELETE', headers: { Authorization: `Device ${st.deviceId}.${st.deviceKey}` } })
    pushServer?.close()
  })

  it('turning on registers the device, uploads the plan and sends a test', async () => {
    expect(push.PUSH_CONFIGURED).toBe(true)
    await push.turnOn(reg as unknown as ServiceWorkerRegistration)
    const st = kv.get('push') as import('../../src/lib/push').PushState
    expect(st).toMatchObject({ on: true, endpoint: fakeSub.endpoint })
    expect(st.deviceId && st.deviceKey && st.scheduleAt).toBeTruthy()
    expect(received.at(-1)?.title).toBe('Reminders are on')
    const devices = await push.listDevices()
    expect(devices.find((d) => d.me)).toMatchObject({ name: 'iPhone', subscribed: true })
  })

  it('a new task due this minute is sent by the next cron run', async () => {
    // The next whole minute at least 31 s away (reminders closer than 30 s count as passed).
    const target = Math.ceil((Date.now() + 31_000) / 60_000) * 60_000
    const now = new Date(target)
    const due = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    data.tasks.push({ id: 't2', title: 'Call home', due, dueTime: time, priority: 0, done: 0, createdAt: 0, updatedAt: 0 })
    await push.uploadReminders()
    // Fire the cron for that minute.
    const res = await fetch(`${URL_}/cdn-cgi/local/explorer/api/local/scheduled?worker=hub-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cron: '* * * * *', scheduled_time: target }),
    })
    expect(res.status).toBe(200)
    await new Promise((r) => setTimeout(r, 1500))
    expect(received.map((r) => r.title)).toContain('Call home')
  })

  it('unchanged data is not uploaded again', async () => {
    const before = (kv.get('push') as import('../../src/lib/push').PushState).scheduleAt
    await push.uploadReminders()
    expect((kv.get('push') as import('../../src/lib/push').PushState).scheduleAt).toBe(before)
  })

  it('turning off stops notifications to this device', async () => {
    await push.turnOff()
    expect(subscribed).toBeNull()
    const devices = await push.listDevices()
    expect(devices.find((d) => d.me)?.subscribed).toBe(false)
  })
})
