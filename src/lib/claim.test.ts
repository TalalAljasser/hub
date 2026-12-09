import { describe, expect, it, vi } from 'vitest'
import { CLAIM_MESSAGES, finishClaim, takeClaim, type ClaimAnswer } from './claim'

describe('takeClaim', () => {
  it('takes the claim code out of the address, keeping the rest', () => {
    expect(takeClaim('#/health?tab=whoop&claim=abc_DEF-123')).toEqual({ code: 'abc_DEF-123', rest: '#/health?tab=whoop' })
    expect(takeClaim('#/mail?claim=abc')).toEqual({ code: 'abc', rest: '#/mail' })
    expect(takeClaim('#/money?claim=abc&tab=import')).toEqual({ code: 'abc', rest: '#/money?tab=import' })
    expect(takeClaim('#/?claim=abc')).toEqual({ code: 'abc', rest: '#/' })
  })

  it('leaves every other address alone, results included', () => {
    for (const hash of ['', '#/', '#/mail?link=google-connected', '#/health?tab=whoop&whoop=denied', '#/calendar?gcal=expired', '#/mail?claim=']) {
      expect(takeClaim(hash)).toBeNull()
    }
  })
})

describe('finishClaim', () => {
  const deps = (answer: () => Promise<ClaimAnswer>) => ({ claim: vi.fn(answer), drop: vi.fn(async () => {}) })

  it('goes to the page that says how it went', async () => {
    const d = deps(async () => ({ result: 'connected', hash: '#/health?tab=whoop&whoop=connected' }))
    expect(await finishClaim('code', d)).toEqual({ hash: '#/health?tab=whoop&whoop=connected' })
    expect(d.claim).toHaveBeenCalledWith('code')
    expect(d.drop).not.toHaveBeenCalled()
  })

  it('says so when someone else started it, or it took too long', async () => {
    expect(await finishClaim('code', deps(async () => ({ result: 'other' })))).toEqual({ message: CLAIM_MESSAGES.other })
    expect(await finishClaim('code', deps(async () => ({ result: 'expired' })))).toEqual({ message: CLAIM_MESSAGES.expired })
  })

  it('only follows a page inside the app, and only known results', async () => {
    expect(await finishClaim('code', deps(async () => ({ result: 'connected', hash: 'https://elsewhere.example/' })))).toEqual({ message: CLAIM_MESSAGES.failed })
    expect(await finishClaim('code', deps(async () => ({ result: '__proto__' })))).toEqual({ message: CLAIM_MESSAGES.failed })
    expect(await finishClaim('code', deps(async () => ({}) as ClaimAnswer))).toEqual({ message: CLAIM_MESSAGES.failed })
  })

  it('drops a sign-in it can’t claim here, so nobody else can', async () => {
    const d = deps(async () => {
      throw new Error('Sign in to sync first (Settings → Sync).')
    })
    expect(await finishClaim('code', d)).toEqual({ message: 'Couldn’t finish connecting. Sign in to sync first (Settings → Sync).' })
    expect(d.drop).toHaveBeenCalledWith('code')

    // Dropping is best-effort.
    const offline = { claim: vi.fn(() => Promise.reject(new Error('offline'))), drop: vi.fn(() => Promise.reject(new Error('offline'))) }
    expect(await finishClaim('code', offline)).toEqual({ message: 'Couldn’t finish connecting. offline' })
  })

  it('doesn’t wait for ever', async () => {
    const d = deps(() => new Promise<ClaimAnswer>(() => {}))
    expect(await finishClaim('code', d, 10)).toEqual({ message: 'Couldn’t finish connecting. The Hub server took too long.' })
    expect(d.drop).toHaveBeenCalledWith('code')
  })
})
