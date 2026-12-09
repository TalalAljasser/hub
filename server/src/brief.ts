/**
 * The morning brief as a notification. The app uploads a snapshot of the coming day and the
 * time the user chose (PUT /brief); at that time the every-minute job writes the brief with
 * Claude (it counts towards the user's daily allowance) and sends it to their devices with
 * reminders on. The app shows the same brief on the hub (GET /brief) instead of writing
 * another one.
 */
import { cleanData, promptContext, runFeature } from './ai'
import { dropSubscription, vapid } from './devices'
import { BRIEF_TITLE, FEATURES, type Data, type Lang } from './prompts'
import { forUser } from './users'
import { HOUR, HttpError, MINUTE, json, type Env } from './util'
import { sendPush, type PushSubscriptionJSON } from './webpush'

/** A brief is written at most this long after its time (the job was down, say); after that it's skipped. */
const LATE = 3 * HOUR
/** Briefs written in one run of the every-minute job. */
const PER_RUN = 10

interface Input {
  lang: Lang
  locale: string
  data: Data
}

/** What GET /brief returns: Claude's answer, for the app to turn into lines and buttons. */
export interface WrittenBrief {
  at: number
  lines: string[]
  actions: unknown[]
}

/** PUT /brief { at, lang, locale, data: { today, links } }: the next brief to send. */
export async function putBrief(env: Env, body: Record<string, unknown>): Promise<Response> {
  const uid = env.user!.id
  const now = Date.now()
  const at = typeof body.at === 'number' && Number.isFinite(body.at) ? Math.floor(body.at / MINUTE) * MINUTE : NaN
  if (!(at > now - MINUTE && at < now + 36 * HOUR)) throw new HttpError(400, 'A brief time is in the next day and a half.')
  const ctx = promptContext(body)
  const input: Input = { ...ctx, data: cleanData(FEATURES.brief, body.data) }
  // A brief being written now, or already sent for this time, isn't replaced (that would send it twice).
  await env.DB.prepare(
    `INSERT INTO briefs (uid, at, state, input, result, updated_at) VALUES (?1, ?2, 'pending', ?3, NULL, ?4)
     ON CONFLICT (uid) DO UPDATE SET at = excluded.at, state = 'pending', input = excluded.input, updated_at = excluded.updated_at
     WHERE briefs.state != 'writing' AND NOT (briefs.state = 'sent' AND briefs.at = excluded.at)`,
  )
    .bind(uid, at, JSON.stringify(input), now)
    .run()
  return json({ ok: true, at })
}

/** DELETE /brief: no more brief notifications (turned off, or nothing worth saying). */
export async function deleteBrief(env: Env): Promise<Response> {
  await env.DB.prepare(`UPDATE briefs SET state = 'off', input = NULL, updated_at = ?2 WHERE uid = ?1 AND state != 'writing'`).bind(env.user!.id, Date.now()).run()
  return json({ ok: true })
}

/** GET /brief: the last brief written, if any. */
export async function getBrief(env: Env): Promise<Response> {
  const row = await env.DB.prepare('SELECT at, state, result FROM briefs WHERE uid = ?1').bind(env.user!.id).first<{ at: number; state: string; result: string | null }>()
  return json({ next: row && row.state === 'pending' ? row.at : null, brief: row?.result ? (JSON.parse(row.result) as WrittenBrief) : null })
}

/** Every minute: writes and sends the briefs that are due. */
export async function sendBriefs(env: Env, now: number): Promise<{ sent: number; skipped: number }> {
  await env.DB.batch([
    env.DB.prepare(`UPDATE briefs SET state = 'skipped', input = NULL WHERE state = 'pending' AND at <= ?1`).bind(now - LATE),
    // Left half-written (the isolate stopped): not tried again, so it can't be paid for twice.
    env.DB.prepare(`UPDATE briefs SET state = 'skipped', input = NULL WHERE state = 'writing' AND updated_at <= ?1`).bind(now - 15 * MINUTE),
  ])
  const { results } = await env.DB.prepare(
    `UPDATE briefs SET state = 'writing', updated_at = ?1
     WHERE uid IN (SELECT uid FROM briefs WHERE state = 'pending' AND at <= ?1 ORDER BY at LIMIT ?2)
     RETURNING uid, at, input`,
  )
    .bind(now, PER_RUN)
    .all<{ uid: string; at: number; input: string | null }>()
  let sent = 0
  let skipped = 0
  await Promise.all(
    results.map(async (row) => {
      const ok = await writeAndSend(env, row.uid, row.at, row.input, now).catch((e: unknown) => {
        console.warn('brief failed', e instanceof HttpError ? e.code ?? e.message : e)
        return false
      })
      if (ok) sent++
      else {
        skipped++
        await env.DB.prepare(`UPDATE briefs SET state = 'skipped', input = NULL, updated_at = ?2 WHERE uid = ?1 AND state = 'writing'`).bind(row.uid, now).run()
      }
    }),
  )
  if (sent || skipped) console.log('briefs', { sent, skipped })
  return { sent, skipped }
}

async function writeAndSend(rawEnv: Env, uid: string, at: number, rawInput: string | null, now: number): Promise<boolean> {
  if (!rawInput) return false
  const { results: devices } = await rawEnv.DB.prepare('SELECT id, sub FROM devices WHERE uid = ?1 AND sub IS NOT NULL').bind(uid).all<{ id: string; sub: string }>()
  // Nowhere to send it: don't spend the allowance.
  if (!devices.length) return false
  const input = JSON.parse(rawInput) as Input
  const env = forUser(rawEnv, uid)
  const answer = (await runFeature(env, 'brief', input.data, { lang: input.lang, locale: input.locale })) as { lines?: unknown; actions?: unknown }
  const lines = (Array.isArray(answer?.lines) ? answer.lines : [])
    .filter((l): l is string => typeof l === 'string')
    .map((l) => l.replace(/^[\s•\-*]+/, '').replace(/\s+/g, ' ').trim().slice(0, 240))
    .filter(Boolean)
    .slice(0, 5)
  if (!lines.length) return false
  const written: WrittenBrief = { at, lines, actions: Array.isArray(answer.actions) ? answer.actions.slice(0, 3) : [] }
  await rawEnv.DB.prepare(`UPDATE briefs SET state = 'sent', input = NULL, result = ?2, updated_at = ?3 WHERE uid = ?1`).bind(uid, JSON.stringify(written), now).run()

  const body = clip(lines.join('\n'), 700)
  const keys = vapid(rawEnv)
  await Promise.all(
    devices.map(async (d) => {
      const sub = JSON.parse(d.sub) as PushSubscriptionJSON
      try {
        const res = await sendPush(sub, { title: BRIEF_TITLE[input.lang] ?? BRIEF_TITLE.en, body, url: '#/', tag: 'hub-brief' }, keys, { ttl: 3 * 3600 })
        if (res.gone) await dropSubscription(rawEnv.DB, d.id, sub.endpoint)
        else if (res.status >= 300) console.warn('brief push failed', res.status, res.text)
      } catch (e) {
        console.warn('brief push error', e)
      }
    }),
  )
  return true
}

function clip(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`
}
