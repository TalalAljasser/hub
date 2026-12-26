import { describe, expect, it } from 'vitest'
import { getPayments, newPayLink, pay, type Payment } from './applepay'
import type { Env } from './util'

/** Just enough of the Worker environment: an in-memory KV. */
function fakeEnv(): Env {
  const store = new Map<string, string>()
  return {
    HUB: {
      get: async (k: string) => store.get(k) ?? null,
      put: async (k: string, v: string) => void store.set(k, v),
      delete: async (k: string) => void store.delete(k),
    },
  } as unknown as Env
}

async function setUp() {
  const env = fakeEnv()
  const res = await newPayLink(env, 'https://hub.test')
  const { url } = (await res.json()) as { url: string }
  return { env, url, token: url.split('/').pop()! }
}

const post = (url: string, body: unknown) =>
  new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

async function queued(env: Env): Promise<Payment[]> {
  return (await getPayments(env)).json() as Promise<Payment[]>
}

describe('pay', () => {
  it('keeps a minus amount as sent, so the app can count it as money in', async () => {
    const { env, url, token } = await setUp()
    await pay(post(url, { merchant: 'Amazon', amount: '-£12.99', card: 'Revolut' }), env, token)
    await pay(post(url, { merchant: 'Tesco', amount: -3.5 }), env, token)
    const [a, b] = await queued(env)
    expect(a).toMatchObject({ merchant: 'Amazon', amount: '-£12.99', card: 'Revolut' })
    expect(a.type).toBeUndefined()
    expect(b.amount).toBe('-3.5')
  })

  it('keeps the transaction type, or a refund flag', async () => {
    const { env, url, token } = await setUp()
    await pay(post(url, { merchant: 'Zara', amount: '£30', type: 'Refund' }), env, token)
    await pay(post(url, { merchant: 'Zara', amount: '£30', 'Transaction Type': 'Purchase' }), env, token)
    await pay(post(url, { merchant: 'Boots', amount: '£4', refund: 'yes' }), env, token)
    const list = await queued(env)
    expect(list.map((p) => p.type)).toEqual(['Refund', 'Purchase', 'Refund'])
  })

  it('takes an amount in Arabic digits without a shop', async () => {
    const { env, url, token } = await setUp()
    await pay(post(url, { amount: '١٢٫٥٠ ر.س' }), env, token)
    expect(await queued(env)).toMatchObject([{ amount: '١٢٫٥٠ ر.س' }])
  })

  it('refuses a wrong link', async () => {
    const { env, url } = await setUp()
    await expect(pay(post(url, { merchant: 'X', amount: '£1' }), env, 'nope')).rejects.toMatchObject({ status: 401 })
  })
})
