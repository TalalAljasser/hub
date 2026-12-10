/**
 * Hub's AI features, through Claude, on each user's own Claude API key (aikeys.ts); the
 * owner's on the server's (ANTHROPIC_API_KEY).
 *
 * POST /ai/run { v: 2, feature, data, images?, lang, locale }: the app names a feature
 * (prompts.ts) and sends its data; the instructions, the model and the limits are the
 * server's. POST /ai/draft writes or changes an email. Each request is checked as
 * limits.ts says, and paid for by whoever's key it runs on.
 *
 * Errors for a request with v: 2 come back as { error: <code>, message }, e.g.
 * 'ai_no_key', for the app to say in its own (translated) words. Older versions of the
 * app get a message to show instead.
 */
import Anthropic from '@anthropic-ai/sdk'
import { keyFor, type KeySource } from './aikeys'
import { costOf, modelFor, settle, takeTicket, worstCase, MODELS } from './limits'
import { DRAFT_SCHEMA, FEATURES, draftSystem, type Data, type Effort, type Feature, type Lang, type PromptContext } from './prompts'
import { HttpError, json, parseJson, readBody, type Env } from './util'

/** Big enough for one photo (the app sends at most 1568 px JPEGs) and the largest data. */
export const AI_RUN_MAX_BODY = 4 * 1024 * 1024
const MAX_IMAGE = 3 * 1024 * 1024
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const
type ImageType = (typeof IMAGE_TYPES)[number]

/* ---------- The routes ---------- */

/** POST /ai/run and POST /ai/draft for a signed-in device. */
export async function aiRoute(req: Request, env: Env, device: string, which: 'run' | 'draft'): Promise<Response> {
  let coded = false
  try {
    const body = parseJson(await readBody(req, which === 'run' ? AI_RUN_MAX_BODY : 256 * 1024).catch(tooBig))
    coded = body.v === 2
    return which === 'run' ? await aiRun(env, body, device) : await aiDraft(env, body, device)
  } catch (e) {
    // Coded errors (no key, pause, size…) answer with the code for the app to word; others as usual.
    if (!coded || !(e instanceof HttpError) || !e.code) throw e
    return json({ error: e.code, message: e.message }, e.status)
  }
}

function tooBig(e: unknown): never {
  if (e instanceof HttpError && e.status === 413) throw new HttpError(413, 'That’s too much for AI in one go.', 'ai_too_big')
  throw e
}

/** The app's language and locale. Versions before Arabic send neither. */
export function promptContext(body: Record<string, unknown>): PromptContext {
  const lang: Lang = body.lang === 'ar' ? 'ar' : 'en'
  const locale = typeof body.locale === 'string' && /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,6}$/.test(body.locale) ? body.locale : lang === 'ar' ? 'ar' : 'en-GB'
  return { lang, locale }
}

/** POST /ai/run → { text } or, for a feature with an answer shape, { data } (the parsed JSON). */
export async function aiRun(env: Env, body: Record<string, unknown>, device?: string): Promise<Response> {
  if (typeof body.feature !== 'string') {
    // Versions up to 0.10.0 sent their own instructions: not any more.
    if ('system' in body || 'prompt' in body) throw new HttpError(426, 'This version of Hub is out of date. Update Hub to keep using AI.', 'update_required')
    throw new HttpError(400, 'Nothing to ask.', 'ai_bad_request')
  }
  const f = Object.hasOwn(FEATURES, body.feature) ? FEATURES[body.feature] : undefined
  if (!f) throw new HttpError(400, 'This AI feature isn’t on the Hub server yet.', 'ai_unknown_feature')
  const data = cleanData(f, body.data)
  const images = cleanImages(f, body.images)
  const ctx = promptContext(body)
  const schema = f.schema?.(data)
  const content: Anthropic.Beta.BetaContentBlockParam[] = [...images, { type: 'text', text: f.prompt(data) }]
  const text = await metered(env, { model: modelFor(env, f.tier), system: f.system(ctx), content, schema, effort: f.effort, maxTokens: f.maxTokens, device })
  return json(schema ? { data: parseAnswer(text) } : { text })
}

/** Runs a feature for the server itself (the morning brief): no device, on the user's own key. */
export async function runFeature(env: Env, feature: string, data: Data, ctx: PromptContext): Promise<unknown> {
  const f = FEATURES[feature]
  const clean = cleanData(f, data)
  const schema = f.schema?.(clean)
  const text = await metered(env, { model: modelFor(env, f.tier), system: f.system(ctx), content: [{ type: 'text', text: f.prompt(clean) }], schema, effort: f.effort, maxTokens: f.maxTokens })
  return schema ? parseAnswer(text) : text
}

function parseAnswer(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(502, 'Claude’s answer came back garbled. Try again.', 'ai_bad_answer')
  }
}

const badData = (what: string) => new HttpError(400, `The app sent ${what} the server can’t use. Update Hub.`, 'ai_bad_request')
const overSize = () => new HttpError(413, 'That’s too much for AI in one go.', 'ai_too_big')

/** The feature's own fields, checked: anything else is left out, anything too big is refused (never cut short). */
export function cleanData(f: Feature, raw: unknown): Data {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const out: Data = {}
  for (const [k, field] of Object.entries(f.fields)) {
    const v = src[k]
    if (v === undefined || v === null || v === '') {
      if ('required' in field && field.required) throw badData(`no ${k}`)
      continue
    }
    switch (field.type) {
      case 'text':
        if (typeof v !== 'string') throw badData(k)
        if (v.length > field.max) throw overSize()
        out[k] = v
        break
      case 'json': {
        const s = JSON.stringify(v)
        if (s === undefined) throw badData(k)
        if (s.length > field.max) throw overSize()
        out[k] = v
        break
      }
      case 'list':
        if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) throw badData(k)
        if (v.length > field.maxItems || v.some((x: string) => x.length > field.maxLength)) throw overSize()
        if (field.required && !v.length) throw badData(`no ${k}`)
        out[k] = v
        break
      case 'links':
        if (!Array.isArray(v) || v.length > field.maxItems) throw badData(k)
        out[k] = v.map((l: unknown) => {
          const { id, what } = (l ?? {}) as { id?: unknown; what?: unknown }
          if (typeof id !== 'string' || !/^[a-z][a-z0-9_]{0,29}$/.test(id) || typeof what !== 'string' || what.length > 120) throw badData(k)
          return { id, what: what.replace(/[\r\n]+/g, ' ') }
        })
        break
      case 'bool':
        if (typeof v !== 'boolean') throw badData(k)
        out[k] = v
        break
    }
  }
  return out
}

function cleanImages(f: Feature, raw: unknown): Anthropic.Beta.BetaContentBlockParam[] {
  const list = Array.isArray(raw) ? raw : []
  if (list.length !== f.images) throw badData(f.images ? 'no picture' : 'a picture')
  return list.map((img) => {
    const { mediaType, data } = (img ?? {}) as { mediaType?: unknown; data?: unknown }
    if (typeof data !== 'string' || !IMAGE_TYPES.includes(mediaType as ImageType)) throw new HttpError(400, 'That picture can’t be read.', 'ai_bad_request')
    if (data.length > MAX_IMAGE) throw overSize()
    return { type: 'image', source: { type: 'base64', media_type: mediaType as ImageType, data } }
  })
}

/* ---------- Email drafting ---------- */

interface Draft {
  to: string[]
  subject: string
  body: string
}

/** Strings from the request; tags are dropped so text from an email can't close the block it's quoted in and pose as the user's notes. */
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max).replace(/<\/?\s*(email|contacts|draft|notes)\b[^>]*>/gi, '') : '')

/** POST /ai/draft { notes, current?, change?, replyTo?, contacts?, name?, school?, lang?, locale?, v? } → { to, subject, body } */
export async function aiDraft(env: Env, body: Record<string, unknown>, device?: string): Promise<Response> {
  const notes = str(body.notes, 8000).trim()
  const current = body.current && typeof body.current === 'object' ? (body.current as Record<string, unknown>) : null
  const change = str(body.change, 1000).trim()
  if (!notes && !(current && change)) throw new HttpError(400, 'Write or say what the email should say first.', 'ai_bad_request')

  const parts: string[] = []
  const name = str(body.name, 80).trim()
  if (name) parts.push(`The user's name: ${name}`)
  if (body.school === true) parts.push('Sending from their school or work account.')
  const contacts = Array.isArray(body.contacts) ? body.contacts.slice(0, 80) : []
  const contactLines = contacts
    .map((c) => (c && typeof c === 'object' ? `${str((c as Record<string, unknown>).name, 80)} <${str((c as Record<string, unknown>).email, 120)}>` : ''))
    .filter((l) => l.includes('@'))
  if (contactLines.length) parts.push(`<contacts>\n${contactLines.join('\n')}\n</contacts>`)
  const reply = body.replyTo && typeof body.replyTo === 'object' ? (body.replyTo as Record<string, unknown>) : null
  if (reply) {
    parts.push(`Replying to this email:\n<email>\nFrom: ${str(reply.from, 200)}\nSubject: ${str(reply.subject, 300)}\n\n${str(reply.text, 8000)}\n</email>`)
  }
  if (current) {
    const to = Array.isArray(current.to) ? current.to.map((t) => str(t, 120)).join(', ') : str(current.to, 500)
    parts.push(`Current draft:\n<draft>\nTo: ${to}\nSubject: ${str(current.subject, 300)}\n\n${str(current.body, 12000)}\n</draft>`)
  }
  if (notes) parts.push(`The user's notes:\n<notes>\n${notes}\n</notes>`)
  if (change) parts.push(`Change to make: ${change}`)

  const text = await metered(env, {
    model: modelFor(env, 'smart'),
    system: draftSystem(promptContext(body)),
    content: [{ type: 'text', text: parts.join('\n\n') }],
    schema: DRAFT_SCHEMA,
    effort: 'low',
    maxTokens: 8000,
    device,
    tooLong: 'That came out too long. Try shorter notes.',
    refusal: 'Claude wouldn’t write that one.',
  })
  const draft = parseAnswer(text) as Partial<Draft>
  const to = Array.isArray(draft.to) ? draft.to.filter((t) => typeof t === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)).slice(0, 20) : []
  return json({ to, subject: String(draft.subject ?? '').slice(0, 300), body: String(draft.body ?? '') })
}

/* ---------- One counted Claude request ---------- */

interface ClaudeCall {
  model: string
  system: string
  content: Anthropic.Beta.BetaContentBlockParam[]
  /** JSON schema for structured output; the answer is then JSON text. */
  schema?: Record<string, unknown>
  effort: Effort
  maxTokens: number
  /** The device asking (for its rate limit); none for the server's own requests. */
  device?: string
  tooLong?: string
  refusal?: string
}

/**
 * Asks Claude on the user's key (the owner's: the server's), after the checks in limits.ts.
 * Requests on the server's key are put on the month. Returns the answer's text.
 */
async function metered(env: Env, call: ClaudeCall): Promise<string> {
  const key = await keyFor(env)
  if (!key) {
    if (env.user?.owner) throw new HttpError(503, 'AI isn’t set up on the Hub server.', 'ai_not_configured')
    throw new HttpError(403, 'Add your Claude API key in Settings to use AI.', 'ai_no_key')
  }
  const serverKey = key.source === 'server'
  const chars = call.system.length + call.content.reduce((n, b) => n + (b.type === 'text' ? b.text.length : 0), 0)
  const images = call.content.filter((b) => b.type === 'image').length
  const reserve = serverKey ? worstCase(call.model, chars, images, call.maxTokens) : 0
  const ticket = await takeTicket(env, { device: call.device, serverKey, reserve })
  let cost = 0
  try {
    const res = await ask(key.apiKey, key.source, call)
    cost = costOf(call.model, res.usage as Parameters<typeof costOf>[1])
    if (res.stop_reason === 'refusal') throw new HttpError(422, call.refusal ?? 'Claude wouldn’t do that one.', 'ai_refused')
    if (res.stop_reason === 'max_tokens') throw new HttpError(502, call.tooLong ?? 'That came out too long. Try asking for less.', 'ai_too_long')
    return res.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')?.text ?? ''
  } finally {
    await settle(env, ticket, cost).catch((e: unknown) => console.warn('ai: settling failed', e))
  }
}

/** The request itself, with Claude's errors turned into coded ones (about the user's key, when it's theirs). */
async function ask(apiKey: string, source: KeySource, call: ClaudeCall): Promise<Anthropic.Beta.BetaMessage> {
  const client = new Anthropic({ apiKey })
  const own = source === 'own'
  try {
    return await client.beta.messages.create({
      model: call.model,
      max_tokens: call.maxTokens,
      output_config: { effort: call.effort, ...(call.schema ? { format: { type: 'json_schema', schema: call.schema } } : {}) },
      // If Sonnet or Opus declines (rare false positives), Anthropic retries on its recommended model. Haiku has no fallback.
      ...(call.model === MODELS.fast ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      system: call.system,
      messages: [{ role: 'user', content: call.content }],
    })
  } catch (e) {
    // APIConnectionError is a subclass of APIError, so it has to be checked first.
    if (e instanceof Anthropic.APIConnectionError) throw new HttpError(502, 'Couldn’t reach Claude. Try again.', 'ai_unreachable')
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      if (own) throw new HttpError(403, 'Anthropic didn’t accept your Claude API key. Check it in Settings.', 'ai_key_refused')
      console.error('ai: the Claude API key was refused', e.status)
      throw new HttpError(503, 'AI isn’t working on the Hub server right now.', 'ai_not_configured')
    }
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, 'Claude is busy. Try again in a minute.', 'ai_busy')
    const noCredit = e instanceof Anthropic.PaymentRequiredError || (e instanceof Anthropic.APIError && e.type === 'billing_error') || (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message))
    if (noCredit) {
      if (own) throw new HttpError(402, 'Your Anthropic account is out of credit.', 'ai_key_credit')
      console.error('ai: the Claude API account is out of credit')
      throw new HttpError(503, 'AI is paused for now.', 'ai_paused')
    }
    if (e instanceof Anthropic.BadRequestError) {
      console.warn('ai: bad request', e.message.slice(0, 300))
      throw new HttpError(502, 'Claude couldn’t do that one. Try rewording it.', 'ai_failed')
    }
    if (e instanceof Anthropic.APIError) {
      console.warn('ai: error', e.status, e.message.slice(0, 200))
      throw new HttpError(502, 'Claude is having trouble right now. Try again in a moment.', 'ai_failed')
    }
    throw e
  }
}
