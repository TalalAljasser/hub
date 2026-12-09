/**
 * Whoop: the server keeps the Whoop sign-in (OAuth tokens) and reads recovery, sleep,
 * strain and workouts for the app. Whoop's API is read-only.
 * Needs a Whoop developer app: secrets WHOOP_CLIENT_ID and WHOOP_CLIENT_SECRET, with
 * redirect URL https://<this worker>/whoop/callback.
 */
import { providerOpen, requireProvider } from './providers'
import { parkSignIn, rootEnv, signInReturn, stateUser, type Claimed } from './users'
import { HttpError, MINUTE, getJson, json, putJson, randomToken, type Env } from './util'

const AUTH_URL = 'https://api.prod.whoop.com/oauth/oauth2/auth'
const TOKEN_URL = 'https://api.prod.whoop.com/oauth/oauth2/token'
const API = 'https://api.prod.whoop.com/developer/v2'
const SCOPES = 'offline read:recovery read:cycles read:sleep read:workout read:profile'
const CACHE_MS = 5 * MINUTE

interface Tokens {
  access: string
  refresh: string
  expiresAt: number
}

interface Page<T> {
  records?: T[]
}

interface RecoveryRecord {
  created_at: string
  score_state: string
  score?: { recovery_score: number; resting_heart_rate: number; hrv_rmssd_milli: number; spo2_percentage?: number; skin_temp_celsius?: number }
}
interface SleepRecord {
  end: string
  nap: boolean
  score_state: string
  score?: {
    stage_summary?: { total_in_bed_time_milli?: number; total_awake_time_milli?: number }
    sleep_needed?: Record<string, number>
    sleep_performance_percentage?: number
    sleep_efficiency_percentage?: number
  }
}
interface CycleRecord {
  start: string
  score_state: string
  score?: { strain: number; kilojoule?: number; average_heart_rate?: number }
}
interface WorkoutRecord {
  id: string
  start: string
  end: string
  sport_name?: string
  score_state: string
  score?: { strain: number; average_heart_rate?: number; max_heart_rate?: number; kilojoule?: number }
}

export function whoopConfigured(env: Env): boolean {
  return !!(env.WHOOP_CLIENT_ID && env.WHOOP_CLIENT_SECRET)
}

function notConfigured(): never {
  throw new HttpError(503, 'Whoop isn’t set up on the Hub server yet.')
}

/** Starts connecting: returns Whoop's sign-in page for the app to open. */
export async function whoopStart(env: Env, origin: string, body: Record<string, unknown>): Promise<Response> {
  if (!whoopConfigured(env)) notConfigured()
  requireProvider(env, 'whoop')
  const returnTo = signInReturn(env, body.returnTo)
  const state = randomToken(16)
  // Kept with the state: Whoop sends you back without a device sign-in, so this says whose Whoop it is.
  await putJson(rootEnv(env), `whoop-state:${state}`, { returnTo, ...stateUser(env) }, { expirationTtl: 900 })
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: env.WHOOP_CLIENT_ID!,
    redirect_uri: `${origin}/whoop/callback`,
    scope: SCOPES,
    state,
  })
  return json({ url: `${AUTH_URL}?${q}` })
}

/** What Whoop sent back, kept until the app claims it. */
export interface WhoopSignIn {
  code: string
  redirect: string
}

const page = (result: string) => `#/health?tab=whoop&whoop=${result}`

/** Whoop sends you here after you allow (or deny) access; then back to the app, which claims it. */
export async function whoopCallback(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url)
  const state = url.searchParams.get('state') ?? ''
  const root = rootEnv(env)
  const saved = state ? await getJson<{ returnTo: string; uid?: string }>(root, `whoop-state:${state}`) : null
  if (!saved) return Response.redirect(`${env.APP_URL}${page('expired')}`, 302)
  await root.HUB.delete(`whoop-state:${state}`)
  const code = url.searchParams.get('code')
  if (!code || url.searchParams.get('error')) return Response.redirect(`${saved.returnTo}${page('denied')}`, 302)
  return parkSignIn(env, saved, 'whoop', '#/health?tab=whoop', { code, redirect: `${url.origin}/whoop/callback` } satisfies WhoopSignIn)
}

/** Finishes a Whoop sign-in the app claimed (users.ts): `env` is the user who started it. */
export async function whoopClaim(env: Env, s: WhoopSignIn): Promise<Claimed> {
  try {
    const tokens = await tokenRequest(env, { grant_type: 'authorization_code', code: s.code, redirect_uri: s.redirect })
    await putJson(env, 'whoop', tokens)
    await env.HUB.delete('whoop-summary')
    return { result: 'connected', hash: page('connected') }
  } catch (e) {
    console.warn('whoop connect failed', e instanceof Error ? e.message : e)
    return { result: 'error', hash: page('error') }
  }
}

async function tokenRequest(env: Env, params: Record<string, string>): Promise<Tokens> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, client_id: env.WHOOP_CLIENT_ID!, client_secret: env.WHOOP_CLIENT_SECRET! }),
  })
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string }
  if (!res.ok || !data.access_token) throw new HttpError(res.status === 400 || res.status === 401 ? 401 : 502, `Whoop sign-in failed (${res.status} ${data.error ?? ''})`)
  return { access: data.access_token, refresh: data.refresh_token ?? params.refresh_token ?? '', expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 }
}

/** A working access token, refreshed when needed; null when Whoop isn't connected. */
async function accessToken(env: Env, force = false): Promise<string | null> {
  const t = await getJson<Tokens>(env, 'whoop')
  if (!t) return null
  if (!force && t.expiresAt - 2 * MINUTE > Date.now()) return t.access
  if (!t.refresh) return null
  try {
    // Whoop hands out a new refresh token each time; the old one stops working.
    const next = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token: t.refresh, scope: 'offline' })
    await putJson(env, 'whoop', next)
    return next.access
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) {
      // Two refreshes at once (the half-hourly cron and the app): the other one used up this
      // refresh token and saved a new one, so this isn't a lost sign-in.
      const cur = await getJson<Tokens>(env, 'whoop')
      if (cur && cur.refresh !== t.refresh) return cur.access
      // Access was removed (or the sign-in expired): connect again.
      await env.HUB.delete('whoop')
      return null
    }
    throw e
  }
}

/** Cron: keeps the Whoop sign-in fresh even when the app isn't opened for a while. */
export async function whoopKeepAlive(env: Env): Promise<void> {
  if (!whoopConfigured(env)) return
  const t = await getJson<Tokens>(env, 'whoop')
  // Forced: accessToken alone only refreshes in the last 2 minutes, so 2–15 minutes left did nothing.
  if (t && t.expiresAt - 15 * MINUTE < Date.now()) await accessToken(env, true).catch((e) => console.warn('whoop refresh failed', e))
}

async function get<T>(token: string, path: string): Promise<Page<T>> {
  const res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } })
  if (res.status === 401) throw new HttpError(401, 'Whoop token rejected')
  if (!res.ok) throw new HttpError(502, `Whoop answered ${res.status}`)
  return (await res.json()) as Page<T>
}

const round1 = (n: number) => Math.round(n * 10) / 10
const sportName = (s?: string) => (s ? s.replace(/[_-]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Workout')

export async function whoopSummary(env: Env): Promise<Response> {
  // Not open to this user yet (providers.ts), and not connected: shown as not set up.
  const configured = whoopConfigured(env) && (providerOpen(env, 'whoop') || !!(await env.HUB.get('whoop')))
  const base = { configured, connected: false, workouts: [], updatedAt: Date.now() }
  if (!base.configured) return json(base)
  const cached = await getJson<{ updatedAt: number }>(env, 'whoop-summary')
  if (cached && Date.now() - cached.updatedAt < CACHE_MS) return json(cached)

  let token = await accessToken(env)
  if (!token) return json(base)

  const load = (t: string) =>
    Promise.all([
      get<RecoveryRecord>(t, '/recovery?limit=3'),
      get<SleepRecord>(t, '/activity/sleep?limit=5'),
      get<CycleRecord>(t, '/cycle?limit=1'),
      get<WorkoutRecord>(t, '/activity/workout?limit=10'),
    ])
  let pages: Awaited<ReturnType<typeof load>>
  try {
    pages = await load(token)
  } catch (e) {
    if (!(e instanceof HttpError && e.status === 401)) throw e
    token = await accessToken(env, true)
    if (!token) return json(base)
    pages = await load(token)
  }
  const [recoveries, sleeps, cycles, workouts] = pages

  const rec = recoveries.records?.find((r) => r.score_state === 'SCORED' && r.score)
  const sl = sleeps.records?.find((s) => !s.nap && s.score_state === 'SCORED' && s.score)
  const cyc = cycles.records?.[0]
  const stages = sl?.score?.stage_summary
  const need = sl?.score?.sleep_needed ? Object.values(sl.score.sleep_needed).reduce((a, b) => a + (Number(b) || 0), 0) : 0

  const summary = {
    ...base,
    connected: true,
    recovery: rec?.score && {
      score: Math.round(rec.score.recovery_score),
      hrv: round1(rec.score.hrv_rmssd_milli),
      rhr: Math.round(rec.score.resting_heart_rate),
      spo2: rec.score.spo2_percentage != null ? round1(rec.score.spo2_percentage) : undefined,
      skinTemp: rec.score.skin_temp_celsius != null ? round1(rec.score.skin_temp_celsius) : undefined,
      date: rec.created_at,
    },
    sleep: sl?.score && {
      hours: round1(((stages?.total_in_bed_time_milli ?? 0) - (stages?.total_awake_time_milli ?? 0)) / 3_600_000),
      performance: sl.score.sleep_performance_percentage != null ? Math.round(sl.score.sleep_performance_percentage) : undefined,
      efficiency: sl.score.sleep_efficiency_percentage != null ? Math.round(sl.score.sleep_efficiency_percentage) : undefined,
      needHours: need ? round1(need / 3_600_000) : undefined,
      date: sl.end,
    },
    strain: cyc?.score && {
      score: round1(cyc.score.strain),
      kcal: cyc.score.kilojoule != null ? Math.round(cyc.score.kilojoule / 4.184) : undefined,
      avgHr: cyc.score.average_heart_rate,
      date: cyc.start,
    },
    workouts: (workouts.records ?? [])
      .filter((w) => w.score_state === 'SCORED' && w.score)
      .map((w) => ({
        id: w.id,
        sport: sportName(w.sport_name),
        start: w.start,
        end: w.end,
        strain: round1(w.score!.strain),
        avgHr: w.score!.average_heart_rate,
        maxHr: w.score!.max_heart_rate,
        kcal: w.score!.kilojoule != null ? Math.round(w.score!.kilojoule / 4.184) : undefined,
      })),
  }
  await putJson(env, 'whoop-summary', summary, { expirationTtl: 3600 })
  return json(summary)
}

export async function whoopDisconnect(env: Env): Promise<Response> {
  const token = await accessToken(env).catch(() => null)
  if (token) await fetch(`${API}/user/access`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }).catch(() => null)
  await env.HUB.delete('whoop')
  await env.HUB.delete('whoop-summary')
  return json({ ok: true })
}
