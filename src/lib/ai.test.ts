import { describe, expect, it } from 'vitest'
import { LANG } from '../i18n'
import { AiError, aiCodeText, aiContext, appLanguage, clip, friendlyAiError } from './ai'
import { ApiError } from './push'

describe('AI requests', () => {
  it('say which format they use and the app’s language', () => {
    expect(appLanguage()).toBe(LANG)
    const ctx = aiContext()
    expect(ctx.v).toBe(2)
    expect(ctx.lang).toBe(LANG)
    expect(typeof ctx.locale).toBe('string')
  })

  it('cut text to what the server takes', () => {
    expect(clip('abcdef', 3)).toBe('abc')
    expect(clip('abc', 3)).toBe('abc')
  })
})

describe('friendlyAiError', () => {
  it('turns the server’s codes into plain messages', () => {
    const noKey = friendlyAiError(new ApiError(403, 'ai_no_key'))
    expect(noKey).toBeInstanceOf(AiError)
    expect((noKey as AiError).message).toBe('AI runs on your own Claude account. Add your Claude API key to use it.')
    expect((noKey as AiError).code).toBe('ai_no_key')
    expect((friendlyAiError(new ApiError(400, 'ai_key_refused')) as Error).message).toMatch(/^Anthropic didn’t accept that key/)
    expect((friendlyAiError(new ApiError(402, 'ai_key_credit')) as Error).message).toMatch(/out of credit/)
    expect((friendlyAiError(new ApiError(503, 'ai_paused')) as Error).message).toBe('AI is paused for now. Try again later.')
    expect((friendlyAiError(new ApiError(426, 'update_required')) as Error).message).toBe('Update Hub to keep using this.')
  })

  it('knows a too-big request by its status alone', () => {
    expect((friendlyAiError(new ApiError(413, 'Too big')) as Error).message).toBe(aiCodeText('ai_too_big'))
  })

  it('leaves other errors as they are', () => {
    const offline = new Error('Couldn’t reach the reminder server. Check your connection.')
    expect(friendlyAiError(offline)).toBe(offline)
    const other = new ApiError(401, 'Unknown device')
    expect(friendlyAiError(other)).toBe(other)
  })
})
