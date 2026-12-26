import { liveQuery } from 'dexie'
import type { UserLogin } from 'dexie-cloud-addon'
import { APP_NAME, SERVER_URL, VAPID_PUBLIC_KEY } from '../config'
import { SYNC_URL, db, getSetting, setSetting } from '../db'
import { LANG, t } from '../i18n'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from './prayer'
import { toKey } from './dates'
import { DEFAULT_REMINDER_PREFS, getPref, readPref, type ReminderPrefs } from './prefs'
import { getProfile } from './profile'
import { REMINDER_DAYS, buildPrayerSchedule, buildSchedule, fingerprint, type Reminder, type ScheduleData } from './reminders'
import { extraReminders, reminderSources } from './reminderSources'
import { knownServerAccess } from '../features/profile/serverAccess'
import { isForgottenDevice } from '../features/profile/serverAccessLogic'
import '../features/reminderSources'

/**
 * Push reminders. The app works out the next two weeks of reminders and uploads them
 * to the reminder server (server/), which sends each one as a notification when it's
 * due, even with the app closed. Any signed-in device keeps the list up to date, so a
 * task added on the laptop still reminds you on the phone.
 */

export const PUSH_URL = SERVER_URL || undefined
const VAPID_KEY = VAPID_PUBLIC_KEY || undefined
export const PUSH_CONFIGURED = !!(PUSH_URL && VAPID_KEY && SYNC_URL)

export interface PushState {
  /** This device's id and key with the reminder server. */
  deviceId?: string
  deviceKey?: string
  /** The sync account it was registered for. */
  userId?: string
  /** Notifications are on for this device. */
  on: boolean
  /** ...including the five prayer times. */
  prayers: boolean
  endpoint?: string
  dataHash?: string
  scheduleAt?: number
  prayerHash?: string
  prayerAt?: number
  /** The server may not have this device's latest one-off reminders (the upload failed). */
  onceUnsent?: boolean
}

export const DEFAULT_PUSH: PushState = { on: false, prayers: true }

export interface DeviceInfo {
  id: string
  name: string
  subscribed: boolean
  prayers: boolean
  me: boolean
}

const KEY = 'push'
const HOUR = 3_600_000

export class PushError extends Error {}

export class ApiError extends PushError {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** 'install': iPhone/iPad Safari, where notifications only work in the Home Screen app. */
export function pushSupport(): 'ok' | 'install' | 'unsupported' {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'ok'
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone
  return ios && !standalone ? 'install' : 'unsupported'
}

export function deviceName(): string {
  const ua = navigator.userAgent
  if (/iPhone/.test(ua)) return 'iPhone'
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad'
  if (/Macintosh/.test(ua)) return 'Mac'
  if (/Android/.test(ua)) return 'Android'
  if (/Windows/.test(ua)) return 'Windows PC'
  return t('Device')
}

async function load(): Promise<PushState> {
  return { ...DEFAULT_PUSH, ...(await getSetting<Partial<PushState>>(KEY, {})) }
}

async function save(patch: Partial<PushState>): Promise<PushState> {
  return db.transaction('rw', db.kv, async () => {
    const next = { ...(await load()), ...patch }
    await setSetting(KEY, next)
    return next
  })
}

async function api<T>(path: string, auth: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(PUSH_URL + path, {
      method,
      headers: { Authorization: auth, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new PushError(t('Couldn’t reach the reminder server. Check your connection.'))
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string }
  if (!res.ok) throw new ApiError(res.status, data.error ?? t('Reminder server error ({status})', { status: res.status }))
  return data as T
}

/** Calls the server as this device; forgets the device if the server no longer knows it. */
async function deviceApi<T>(st: PushState, path: string, method = 'GET', body?: unknown): Promise<T> {
  try {
    return await api<T>(path.replace(':id', st.deviceId!), `Device ${st.deviceId}.${st.deviceKey}`, method, body)
  } catch (e) {
    // Only when the server itself has forgotten this device: a 401 passed on from Whoop or Google
    // means that connection needs signing in again, and mustn't switch reminders off.
    if (e instanceof ApiError && isForgottenDevice(e.status, e.message)) await forgetDevice(st.deviceId!)
    throw e
  }
}

/** Forgets the registration the server refused, unless a newer one has been saved meanwhile. */
function forgetDevice(deviceId: string): Promise<void> {
  return db.transaction('rw', db.kv, async () => {
    if ((await load()).deviceId !== deviceId) return
    await save({ deviceId: undefined, deviceKey: undefined, on: false, dataHash: undefined, prayerHash: undefined })
  })
}

/** A current Dexie Cloud sign-in token, which proves to the server that this is you. */
async function signInToken(): Promise<string> {
  const fresh = (u?: Partial<UserLogin>) =>
    !!u?.isLoggedIn && !!u.accessToken && (!u.accessTokenExpiration || new Date(u.accessTokenExpiration).getTime() > Date.now() + 60_000)
  let user: Partial<UserLogin> | undefined = db.cloud.currentUser.value
  if (!user?.isLoggedIn) throw new PushError(t('Sign in to sync first (Settings → Sync & account).'))
  if (!fresh(user)) {
    // Syncing renews the sign-in token.
    await db.cloud.sync({ wait: true, purpose: 'pull' })
    const logins = (await db.table('$logins').toArray()) as UserLogin[]
    user = logins.find((l) => l.isLoggedIn) ?? db.cloud.currentUser.value
  }
  if (!fresh(user)) throw new PushError(t('Couldn’t confirm your sign-in. Check your connection and try again.'))
  return user!.accessToken!
}

/** One-off notifications waiting on this device. */
const ONCE_KEY = 'push-once'

/** Who's signed in to sync, if anyone. */
const signedInAs = (): string | undefined => {
  const u = db.cloud.currentUser.value
  return u?.isLoggedIn ? u.userId : undefined
}

/**
 * This device's registration belongs to whoever is signed in now. It outlives a sign-out
 * (so signing in again doesn't make a second device), but it still opens the account it was
 * made for, so it's never used for another one.
 */
const isOurs = (st: PushState) => {
  const me = signedInAs()
  return !!me && !!st.deviceId && (!st.userId || st.userId === me)
}

/** The account this device was registered for, noted before signing out. */
export async function rememberDeviceOwner(): Promise<void> {
  const st = await load()
  const me = signedInAs()
  if (st.deviceId && !st.userId && me) await save({ userId: me })
}

let registering: { user: string; done: Promise<PushState> } | null = null

/** This device's registration for whoever is signed in, made if there isn't one. */
async function ensureDevice(): Promise<PushState> {
  const me = signedInAs()
  if (!me) throw new PushError(t('Sign in to sync first (Settings → Sync & account).'))
  const st = await load()
  if (st.deviceId && st.deviceKey && st.userId === me) return st
  // Calls made at the same time share one registration, or each would add a device.
  if (registering?.user !== me) {
    const done: Promise<PushState> = register(me).finally(() => {
      if (registering?.done === done) registering = null
    })
    registering = { user: me, done }
  }
  return registering.done
}

async function register(me: string): Promise<PushState> {
  // Read again: one that just finished may have saved it.
  const st = await load()
  if (st.deviceId && st.deviceKey) {
    if (st.userId === me) return st
    // Registered before this was recorded: it's the account that has been signed in since.
    if (!st.userId) return save({ userId: me })
    // Someone else's: stop their reminders coming here, and start afresh.
    await api(`/devices/${st.deviceId}`, `Device ${st.deviceId}.${st.deviceKey}`, 'PUT', { sub: null, prayers: null, once: [] }).catch(() => {})
    await setSetting(ONCE_KEY, {})
    await save({ deviceId: undefined, deviceKey: undefined, userId: undefined, on: false, prayers: true, endpoint: undefined, dataHash: undefined, prayerHash: undefined, onceUnsent: undefined })
  }
  const { id, key } = await api<{ id: string; key: string }>('/devices', `Bearer ${await signInToken()}`, 'POST', { name: deviceName() })
  return save({ deviceId: id, deviceKey: key, userId: me, dataHash: undefined, prayerHash: undefined })
}

function vapidBytes(): Uint8Array<ArrayBuffer> {
  const b64 = VAPID_KEY!.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '==='.slice((b64.length + 3) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 8000))])
  if (!reg) throw new PushError(t('{app}’s offline helper isn’t running yet. Reload the app and try again.', { app: APP_NAME }))
  return reg
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker?.getRegistration()
  return (await reg?.pushManager.getSubscription()) ?? null
}

/* ---------- What the Settings screen calls ---------- */

/** How far turning on got, for the error report. */
let step = ''

/**
 * Must be called straight from a tap, with nothing awaited first: iPhone only lets a
 * site ask about notifications in direct response to a tap. Pass the service worker
 * registration fetched ahead of time, so subscribing starts immediately; Safari shows
 * its "Allow notifications" prompt as part of subscribing.
 */
export function turnOn(reg: ServiceWorkerRegistration | null): Promise<void> {
  if (!PUSH_CONFIGURED) return Promise.reject(new PushError(t('Reminders aren’t set up in this version of {app}.', { app: APP_NAME })))
  const key = vapidBytes()
  step = 'subscribe'
  const subscribing = reg
    ? reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
    : Notification.requestPermission().then(async (p) => {
        if (p !== 'granted') throw new DOMException('Notifications were not allowed', 'NotAllowedError')
        return (await registration()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      })
  return finishTurnOn(subscribing, key).catch((e: unknown) => {
    void reportProblem(step, e)
    throw friendlyError(e)
  })
}

async function finishTurnOn(subscribing: Promise<PushSubscription>, key: Uint8Array<ArrayBuffer>): Promise<void> {
  let sub: PushSubscription
  try {
    sub = await subscribing
  } catch (e) {
    // Subscribed before with a different key: replace it (permission is already given).
    if (!(e instanceof DOMException && e.name === 'InvalidStateError')) throw e
    step = 'resubscribe'
    const reg = await registration()
    await (await reg.pushManager.getSubscription())?.unsubscribe()
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  }
  step = 'register'
  const st = await ensureDevice()
  step = 'save'
  await deviceApi(st, '/devices/:id', 'PUT', { sub: sub.toJSON(), name: deviceName() })
  // `prayers` is left alone: turning reminders off and on must keep that choice.
  await save({ on: true, endpoint: sub.endpoint, prayerHash: undefined })
  step = 'upload'
  await uploadReminders(true)
  step = 'test'
  await sendTest()
}

function friendlyError(e: unknown): Error {
  if (e instanceof PushError) return e
  if (e instanceof DOMException && e.name === 'NotAllowedError') {
    return new PushError(
      typeof Notification !== 'undefined' && Notification.permission === 'denied'
        ? t('Notifications are blocked for {app}. On iPhone: Settings → Notifications → {app} → Allow Notifications, then try again.', { app: APP_NAME })
        : t('Notifications weren’t allowed. Tap Turn on reminders again and choose Allow.'),
    )
  }
  const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e)
  return new PushError(t('Couldn’t turn on reminders ({detail}).', { detail }))
}

/** Sends what went wrong to the reminder server's log, so it can be fixed. No personal data. */
async function reportProblem(where: string, e: unknown): Promise<void> {
  try {
    await fetch(`${PUSH_URL}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        step: where,
        name: e instanceof Error ? e.name : typeof e,
        message: e instanceof Error ? e.message : String(e),
        permission: typeof Notification !== 'undefined' ? Notification.permission : 'none',
        standalone: matchMedia('(display-mode: standalone)').matches,
        ua: navigator.userAgent,
        version: __APP_VERSION__,
      }),
    })
  } catch {
    /* offline: nothing to do */
  }
}

export async function turnOff(): Promise<void> {
  const sub = await currentSubscription()
  await sub?.unsubscribe().catch(() => false)
  const st = await load()
  await save({ on: false, endpoint: undefined, prayerHash: undefined })
  if (st.deviceId) await deviceApi(st, '/devices/:id', 'PUT', { sub: null, prayers: null })
}

export async function setPrayerReminders(on: boolean): Promise<void> {
  await save({ prayers: on })
  await uploadReminders(true)
}

export async function sendTest(): Promise<void> {
  const st = await load()
  if (!isOurs(st) || !st.on) throw new PushError(t('Reminders are off on this device.'))
  const res = await deviceApi<{ ok: boolean; status: number; error?: string }>(st, '/devices/:id/test', 'POST', { lang: LANG })
  if (!res.ok) throw new PushError(t('The notification service refused the test ({status}). Try turning reminders off and on again.', { status: res.status }))
}

export async function listDevices(): Promise<DeviceInfo[]> {
  const st = await load()
  if (!isOurs(st)) return []
  return deviceApi<DeviceInfo[]>(st, '/devices')
}

/** Calls the Hub server as this device, registering it first if needed (needs sync sign-in). */
export async function serverApi<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (!PUSH_URL) throw new PushError(t('The {app} server isn’t set up in this version.', { app: APP_NAME }))
  const st = await ensureDevice()
  return deviceApi<T>(st, path, method, body)
}

/** Like serverApi, for answers that aren't JSON (e.g. calendar files). */
export async function serverText(path: string): Promise<string> {
  if (!PUSH_URL) throw new PushError(t('The {app} server isn’t set up in this version.', { app: APP_NAME }))
  const st = await ensureDevice()
  let res: Response
  try {
    res = await fetch(PUSH_URL + path, { headers: { Authorization: `Device ${st.deviceId}.${st.deviceKey}` } })
  } catch {
    throw new PushError(t('Couldn’t reach the {app} server. Check your connection.', { app: APP_NAME }))
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string }
    const message = data.error ?? t('{app} server error ({status})', { app: APP_NAME, status: res.status })
    if (isForgottenDevice(res.status, message)) await forgetDevice(st.deviceId!)
    throw new ApiError(res.status, message)
  }
  return res.text()
}

/**
 * A one-off notification to this device only, e.g. "Focus session done" at the end of
 * a study timer. Same `key` replaces an earlier one; `null` cancels it. Returns false
 * (and does nothing) when reminders are off on this device.
 */
export async function scheduleOnce(key: string, reminder: Reminder | null): Promise<boolean> {
  const st = await load()
  if (!PUSH_CONFIGURED || !st.on || !isOurs(st)) return false
  const all = { ...(await getSetting<Record<string, Reminder>>(ONCE_KEY, {})) }
  if (reminder) all[key] = reminder
  else delete all[key]
  for (const [k, r] of Object.entries(all)) if (r.at < Date.now()) delete all[k]
  await setSetting(ONCE_KEY, all)
  // Noted before sending, so it's sent again even if the app closes mid-way.
  await save({ onceUnsent: true })
  try {
    await sendOnce(st)
    return true
  } catch {
    return false
  }
}

/** Sends this device's one-off reminders: the whole list, so an empty one cancels. */
async function sendOnce(st: PushState): Promise<void> {
  const waiting = async () => Object.values(await getSetting<Record<string, Reminder>>(ONCE_KEY, {})).filter((r) => r.at >= Date.now())
  const list = await waiting()
  await deviceApi(st, '/devices/:id', 'PUT', { once: list })
  // Still unsent if the list changed while this one was on its way.
  if (JSON.stringify(await waiting()) === JSON.stringify(list)) await save({ onceUnsent: undefined })
}

/* ---------- Keeping the server's list up to date ---------- */

/**
 * Uploads this device's view of what's coming up, if it changed (or every few hours,
 * so the two-week window keeps moving). Only runs once this device is fully synced,
 * so it never replaces a newer list with an older one.
 */
export async function uploadReminders(force = false): Promise<void> {
  if (!PUSH_CONFIGURED || !navigator.onLine) return
  if (!db.cloud.currentUser.value?.isLoggedIn) return
  if (!force && db.cloud.syncState.value?.phase !== 'in-sync') return
  // The server isn't open to this account yet: it would refuse the list.
  if (knownServerAccess() === 'owner-only') return

  let st = await load()
  if (!st.deviceId) {
    // Nobody has turned reminders on yet: nothing to upload.
    const status = await fetch(`${PUSH_URL}/status`).then((r) => r.json() as Promise<{ active?: boolean }>)
    if (!status.active) return
  }
  st = await ensureDevice()

  if (st.on) {
    // The browser can replace or drop a subscription; keep the server in step.
    const sub = await currentSubscription()
    if (!sub) {
      st = await save({ on: false, endpoint: undefined })
      await deviceApi(st, '/devices/:id', 'PUT', { sub: null, prayers: null })
    } else if (sub.endpoint !== st.endpoint) {
      await deviceApi(st, '/devices/:id', 'PUT', { sub: sub.toJSON() })
      st = await save({ endpoint: sub.endpoint })
    }
  }
  // A focus or rest timer paused or stopped offline: cancel it on the server now.
  if (st.on && st.onceUnsent) await sendOnce(st)

  const stale = (t?: number) => !t || Date.now() - t > 6 * HOUR
  const day = toKey(new Date())

  const now = new Date()
  const [data, prefs, extra] = await Promise.all([
    scheduleData(),
    getPref<ReminderPrefs>('reminders', DEFAULT_REMINDER_PREFS),
    extraReminders(now, REMINDER_DAYS),
  ])
  // The language too: reminders are written in it, so switching uploads them again.
  // And the time zone: "9 am" is another moment after a flight.
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const dataHash = fingerprint([day, LANG, zone, data, prefs, extra])
  if (force || dataHash !== st.dataHash || stale(st.scheduleAt)) {
    const items = [...buildSchedule(data, now, undefined, prefs), ...extra].sort((a, b) => a.at - b.at).slice(0, 1500)
    await deviceApi(st, '/schedule', 'PUT', { items })
    st = await save({ dataHash, scheduleAt: Date.now() })
  }

  if (st.on) {
    // This device's own reminders: prayer times, and those built from its own settings
    // (rain from its location, wind-down from its prayer times).
    const [prayer, own] = await Promise.all([getSetting<PrayerSettings>('prayer', DEFAULT_PRAYER), extraReminders(now, REMINDER_DAYS, true)])
    // Prayer times only while faith features are on (Settings → What's in Hub).
    const want = st.prayers && hasLocation(prayer) && (await getProfile()).faith !== 'none'
    const prayerHash = fingerprint([day, LANG, zone, want, prayer, own])
    if (force || prayerHash !== st.prayerHash || ((want || own.length > 0) && stale(st.prayerAt))) {
      const items = [...(want ? buildPrayerSchedule(prayer) : []), ...own].sort((a, b) => a.at - b.at)
      await deviceApi(st, '/devices/:id', 'PUT', { prayers: items.length ? items : null })
      await save({ prayerHash, prayerAt: Date.now() })
    }
  }
}

/** Everything reminders are made from. */
async function scheduleData(): Promise<ScheduleData> {
  const [tasks, events, lists, exams, courses, subscriptions, expiries, people] = await Promise.all([
    db.tasks.where('done').equals(0).toArray(),
    db.events.toArray(),
    db.lists.toArray(),
    db.exams.toArray(),
    db.courses.toArray(),
    db.subscriptions.toArray(),
    db.expiries.toArray(),
    db.people.toArray(),
  ])
  const bank = await readPref<{ connected?: boolean; expired?: boolean; bank?: string; validUntil?: string }>('bank')
  const bankLink = bank?.connected && !bank.expired && bank.validUntil ? { name: bank.bank ?? t('Bank'), until: bank.validUntil } : undefined
  return { tasks, events, lists, exams, courses, subscriptions, expiries, people, ...(bankLink ? { bankLink } : {}) }
}

let running: Promise<void> | null = null
let again = false
let timer: ReturnType<typeof setTimeout> | undefined

function runSoon(delay = 2000) {
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (running) {
      again = true
      return
    }
    running = uploadReminders()
      .catch((e) => console.warn('Reminders:', e))
      .finally(() => {
        running = null
        if (again) {
          again = false
          runSoon(0)
        }
      })
  }, delay)
}

/** Keeps reminders current in the background whenever data, sync or the day changes. */
export function startReminderSync(): void {
  if (!PUSH_CONFIGURED) return
  // Features' own reminders (leave-by, bedtime, people…) re-plan when their tables change.
  const extraTables = () => [...new Set(reminderSources().flatMap((s) => s.tables))].filter((t) => db.tables.some((x) => x.name === t))
  liveQuery(() =>
    Promise.all([
      scheduleData(),
      readPref('reminders'),
      // Turning faith features off or on changes the prayer reminders.
      readPref('profile'),
      db.kv.get('prayer'),
      ...extraTables().map((t) => db.table(t).toArray()),
    ]),
  ).subscribe({
    next: () => runSoon(),
    error: (e) => console.warn('Reminders:', e),
  })
  db.cloud.syncState.subscribe((s) => {
    if (s.phase === 'in-sync') runSoon()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') runSoon(500)
  })
  addEventListener('online', () => runSoon())
  setInterval(() => runSoon(0), HOUR / 2)

  // Tapping a notification while Hub is open: go to what it's about.
  navigator.serviceWorker?.addEventListener('message', (e: MessageEvent<{ type?: string; url?: string }>) => {
    if (e.data?.type === 'hub-open' && typeof e.data.url === 'string' && e.data.url.startsWith('#')) location.hash = e.data.url
  })
}
