import { describe, expect, it } from 'vitest'
import { replyRecipients } from './mail'

describe('replyRecipients', () => {
  const from = { name: 'Moodle', email: 'noreply@moodle.ucl.ac.uk' }
  it('answers the Reply-To addresses when the email has them', () => {
    expect(replyRecipients({ from, replyToAddresses: [{ name: 'Forum', email: 'forum+123@moodle.ucl.ac.uk' }] })).toBe('forum+123@moodle.ucl.ac.uk')
  })
  it('falls back to the sender', () => {
    expect(replyRecipients({ from })).toBe('noreply@moodle.ucl.ac.uk')
    expect(replyRecipients({ from, replyToAddresses: [{ name: '', email: 'not an address' }] })).toBe('noreply@moodle.ucl.ac.uk')
  })
})
