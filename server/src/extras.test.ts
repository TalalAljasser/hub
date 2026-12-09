import { describe, expect, it } from 'vitest'
import { privateHost } from './extras'

describe('privateHost', () => {
  it('blocks local and private addresses, allows public ones', () => {
    for (const h of ['localhost', 'foo.localhost', 'printer.local', 'x.internal', '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '[::1]'])
      expect(privateHost(new URL(`https://${h}/`).hostname), h).toBe(true)
    // URL() turns other spellings of loopback into dotted form first.
    expect(privateHost(new URL('https://2130706433/').hostname)).toBe(true)
    expect(privateHost(new URL('https://0x7f.1/').hostname)).toBe(true)
    for (const h of ['moodle.example.ac.uk', 'calendar.google.com', '172.32.0.1', '8.8.8.8', '10.example.com']) expect(privateHost(new URL(`https://${h}/`).hostname), h).toBe(false)
  })
})
