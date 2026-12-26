import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildMime, decodeB64u, decodeWords, encodeWord, htmlToText, mailSend, parseAddress, parseAddressList } from './mail'
import type { Env } from './util'

const fromB64u = (s: string) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')

describe('buildMime', () => {
  it('builds a plain-text email Gmail can send', () => {
    const raw = buildMime({ to: ['a@x.com', 'b@y.org'], cc: [], subject: 'Hello', text: 'Hi there\nLine two' })
    expect(raw).not.toMatch(/[+/=]/)
    const mime = fromB64u(raw)
    expect(mime).toContain('To: a@x.com, b@y.org\r\n')
    expect(mime).toContain('Subject: Hello\r\n')
    expect(mime).not.toContain('Cc:')
    const body = mime.split('\r\n\r\n')[1].replace(/\r\n/g, '')
    expect(Buffer.from(body, 'base64').toString('utf8')).toBe('Hi there\r\nLine two')
  })

  it('threads replies and encodes non-English subjects', () => {
    const mime = fromB64u(buildMime({ to: ['a@x.com'], cc: ['c@z.com'], subject: 'سلام', text: 'x', inReplyTo: '<m1@x>', references: '<m0@x> <m1@x>' }))
    expect(mime).toContain('Cc: c@z.com\r\n')
    expect(mime).toContain('In-Reply-To: <m1@x>\r\n')
    expect(mime).toContain('References: <m0@x> <m1@x>\r\n')
    expect(mime).toContain(`Subject: ${encodeWord('سلام')}\r\n`)
    expect(decodeWords(encodeWord('سلام'))).toBe('سلام')
  })
})

describe('headers', () => {
  it('decodes encoded words', () => {
    expect(decodeWords('=?UTF-8?Q?Caf=C3=A9_menu?=')).toBe('Café menu')
    expect(decodeWords('Plain')).toBe('Plain')
  })

  it('reads addresses', () => {
    expect(parseAddress('"Smith, Jane" <jane@example.ac.uk>')).toEqual({ name: 'Smith, Jane', email: 'jane@example.ac.uk' })
    expect(parseAddress('bob@x.com')).toEqual({ name: '', email: 'bob@x.com' })
    expect(parseAddressList('"Smith, Jane" <jane@example.ac.uk>, bob@x.com')).toEqual([
      { name: 'Smith, Jane', email: 'jane@example.ac.uk' },
      { name: '', email: 'bob@x.com' },
    ])
  })
})

describe('htmlToText', () => {
  it('keeps the words and line breaks, drops styles', () => {
    expect(htmlToText('<style>p{color:red}</style><p>Hello&nbsp;there</p><p>See <a href="x">this</a> &amp; that<br>Bye</p>')).toBe(
      'Hello there\nSee this & that\nBye',
    )
  })
  it('survives an impossible character code, and only bullets list items', () => {
    expect(htmlToText('<link rel="x"><p>Hi &#99999999;</p><li>One</li>')).toBe('Hi &#99999999;\n• One')
  })
})

describe('long subjects', () => {
  it('folds a long non-English subject into short encoded words that decode back', () => {
    const subject = '关于下周二研讨会的安排'.repeat(25) + ' 🎓'
    const mime = fromB64u(buildMime({ to: ['a@x.com'], cc: [], subject, text: 'x' }))
    const header = /\r\nSubject: ([\s\S]*?)\r\n(?! )/.exec('\r\n' + mime)![1]
    for (const line of header.split('\r\n')) expect(line.length).toBeLessThanOrEqual(80)
    for (const word of header.match(/=\?[^?]+\?B\?[^?]*\?=/g)!) expect(word.length).toBeLessThanOrEqual(75)
    expect(decodeWords(header)).toBe(subject)
  })
})

describe('body charsets', () => {
  it('reads a Latin-1 body as Latin-1', () => {
    const data = Buffer.from([0x43, 0x61, 0x66, 0xe9]).toString('base64url')
    expect(decodeB64u(data, 'iso-8859-1')).toBe('Café')
    expect(decodeB64u(Buffer.from('Café').toString('base64url'))).toBe('Café')
    expect(decodeB64u(Buffer.from('ok').toString('base64url'), 'no-such-charset')).toBe('ok')
  })
})

describe('mailSend', () => {
  const kv = new Map<string, string>()
  const env = {
    HUB: {
      get: async (k: string) => kv.get(k) ?? null,
      put: async (k: string, v: string) => void kv.set(k, v),
      delete: async (k: string) => void kv.delete(k),
    },
  } as unknown as Env
  const sends: { raw: string; threadId?: string }[] = []

  function fakeGmail(original: 'found' | 'gone') {
    kv.clear()
    sends.length = 0
    kv.set('mail:google', JSON.stringify({ access: 'tok', refresh: 'r', expiresAt: Date.now() + 3_600_000 }))
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url.endsWith('/messages/send')) {
        sends.push(JSON.parse(String(init?.body)))
        return Response.json({ id: `sent${sends.length}` })
      }
      if (url.includes('/messages/orig1?')) {
        if (original === 'gone') return Response.json({ error: { message: 'Not Found' } }, { status: 404 })
        return Response.json({ id: 'orig1', threadId: 't1', payload: { headers: [{ name: 'Message-ID', value: '<m1@x>' }] } })
      }
      throw new Error(`unexpected fetch ${url}`)
    })
  }
  afterEach(() => vi.unstubAllGlobals())

  it('sends a draft once even if Send is tapped again', async () => {
    fakeGmail('found')
    const body = { to: ['a@x.com'], subject: 'Hi', body: 'Hello', key: 'draft1' }
    expect((await mailSend(env, 'google', body)).status).toBe(200)
    expect(await (await mailSend(env, 'google', body)).json()).toMatchObject({ ok: true, repeat: true })
    expect(sends).toHaveLength(1)
    // An edited draft is a different email.
    await mailSend(env, 'google', { ...body, body: 'Hello again' })
    expect(sends).toHaveLength(2)
  })

  it('threads replies, and still sends one whose original was deleted', async () => {
    fakeGmail('found')
    await mailSend(env, 'google', { to: ['a@x.com'], subject: 'Re: Hi', body: 'Yes', replyTo: 'orig1' })
    expect(sends[0].threadId).toBe('t1')
    expect(fromB64u(sends[0].raw)).toContain('In-Reply-To: <m1@x>\r\n')

    fakeGmail('gone')
    await mailSend(env, 'google', { to: ['a@x.com'], subject: 'Re: Hi', body: 'Yes', replyTo: 'orig1' })
    expect(sends).toHaveLength(1)
    expect(sends[0].threadId).toBeUndefined()
  })

  it('answers in Outlook with the subject you typed', async () => {
    kv.clear()
    kv.set('mail:microsoft', JSON.stringify({ access: 'tok', refresh: 'r', expiresAt: Date.now() + 3_600_000 }))
    const posts: { url: string; body: { message: Record<string, unknown>; comment?: string } }[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      posts.push({ url, body: JSON.parse(String(init?.body)) })
      return new Response(null, { status: 202 })
    })
    await mailSend(env, 'microsoft', { to: ['a@x.com'], subject: 'New subject', body: 'Yes', replyTo: 'orig1' })
    expect(posts).toHaveLength(1)
    expect(posts[0].url).toContain('/messages/orig1/reply')
    expect(posts[0].body.message.subject).toBe('New subject')
    // Outlook refuses a body and a comment together.
    expect(posts[0].body.message.body).toBeUndefined()
  })

  it('doesn’t take two addresses joined by an Arabic comma for one', async () => {
    fakeGmail('found')
    await expect(mailSend(env, 'google', { to: ['a@x.com،b@y.com'], subject: 'Hi', body: 'x' })).rejects.toMatchObject({ status: 400 })
    expect(sends).toHaveLength(0)
  })
})
