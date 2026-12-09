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
    const used = friendlyAiError(new ApiError(429, 'ai_allowance'))
    expect(used).toBeInstanceOf(AiError)
    expect((used as AiError).message).toBe('Today’s AI allowance is used up. It comes back tomorrow.')
    expect((used as AiError).code).toBe('ai_allowance')
    expect((friendlyAiError(new ApiError(503, 'ai_paused')) as Error).message).toBe('AI is paused for now. Try again later.')
    expect((friendlyAiError(new ApiError(503, 'ai_budget')) as Error).message).toBe('AI is paused for now. Try again later.')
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
