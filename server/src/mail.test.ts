import { describe, expect, it } from 'vitest'
import { buildMime, decodeWords, encodeWord, htmlToText, parseAddress, parseAddressList } from './mail'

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
    expect(parseAddress('"Smith, Jane" <jane@ucl.ac.uk>')).toEqual({ name: 'Smith, Jane', email: 'jane@ucl.ac.uk' })
    expect(parseAddress('bob@x.com')).toEqual({ name: '', email: 'bob@x.com' })
    expect(parseAddressList('"Smith, Jane" <jane@ucl.ac.uk>, bob@x.com')).toEqual([
      { name: 'Smith, Jane', email: 'jane@ucl.ac.uk' },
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
})
