import { describe, expect, it, vi } from 'vitest'
import { EB, OWNER, call, claimAs, comeBack, h, register, setUpServer, startSignIn, stored, type TestDevice } from '../test/harness'
import { keepKeys, type BankAccount, type BankTx, type KnownAccount } from './bank'
import { userKey } from './users'

setUpServer()

const account = (uid: string, over: Partial<BankAccount> = {}): BankAccount => ({ uid, name: 'Main', currency: 'GBP', last4: '1234', ...over })
const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
const coffee = { transaction_amount: { amount: '3.20', currency: 'GBP' }, credit_debit_indicator: 'DBIT', booking_date: day, creditor: { name: 'Cafe' } }

/** The bank: each link gets new account ids, as Enable Banking does. */
function fakeBank(pages: object[][], hash: string | null = 'hash-1') {
  const rest = globalThis.fetch
  let links = 0
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input)
    if (url === `${EB}/sessions`) {
      links++
      return Response.json({
        session_id: `session-${links}`,
        aspsp: { name: 'Revolut', country: 'GB' },
        accounts: [{ uid: `acc-${links}`, name: 'Main', currency: 'GBP', account_id: { iban: 'GB00REVO00000000001234' }, ...(hash ? { identification_hash: hash } : {}) }],
        access: { valid_until: new Date(Date.now() + 90 * 86_400_000).toISOString() },
      })
    }
    if (url.startsWith(`${EB}/accounts/`)) {
      const page = Number(new URL(url).searchParams.get('continuation_key') ?? 0)
      return Response.json({ transactions: pages[page], continuation_key: page + 1 < pages.length ? String(page + 1) : null })
    }
    return rest(input, init)
  })
}

async function link(d: TestDevice) {
  const { claim } = await comeBack(`/bank/callback?state=${await startSignIn(d, '/bank/start')}&code=c`)
  expect(await claimAs(d, claim)).toMatchObject({ result: 'connected' })
}

const read = async (d: TestDevice) =>
  (await call<{ transactions: BankTx[]; accounts: object[] }>('GET', `/bank/transactions?from=${day}`, { auth: d.auth })).data

describe('linking a bank again', () => {
  it('gives the same transactions the same ids, also after unlinking', async () => {
    fakeBank([[{ ...coffee, entry_reference: 'r1' }]])
    const d = await register(OWNER)
    await link(d)
    const first = await read(d)
    await link(d)
    expect((await read(d)).transactions).toEqual(first.transactions)
    await call('DELETE', '/bank', { auth: d.auth })
    await link(d)
    expect((await read(d)).transactions).toEqual(first.transactions)
    // Our own key stays on the server.
    expect(first.accounts).toEqual([{ uid: 'acc-1', name: 'Main', currency: 'GBP', last4: '1234' }])
  })

  it('keeps the ids of a link made before accounts had keys', async () => {
    fakeBank([[{ ...coffee, entry_reference: 'r1' }]])
    const d = await register(OWNER)
    const old = { sessionId: 's0', aspsp: { name: 'Revolut', country: 'GB' }, accounts: [account('old-uid')], validUntil: new Date(Date.now() + 86_400_000).toISOString(), connectedAt: 0 }
    h.kv.set(userKey(h.ownerId, 'bank'), JSON.stringify(old))
    expect((await read(d)).transactions[0].account).toBe('old-uid')
    await link(d)
    expect((await read(d)).transactions[0].account).toBe('old-uid')
    expect(stored(userKey(h.ownerId, 'bank')).accounts[0]).toMatchObject({ uid: 'acc-1', key: 'old-uid' })
  })
})

describe('keepKeys', () => {
  const keys = async (accounts: { account: BankAccount; hash?: string }[], known: KnownAccount[] = []) => {
    const out = await keepKeys('Revolut', accounts, known)
    return { keys: accounts.map((a) => a.account.key), out }
  }

  it('tells accounts apart by currency, and never gives two the same key', async () => {
    const all = () => [
      { account: account('a'), hash: 'h' },
      { account: account('b', { currency: 'EUR' }), hash: 'h' },
      { account: account('c'), hash: 'h' },
    ]
    const first = await keys(all())
    expect(new Set(first.keys).size).toBe(3)
    // In another order, each currency still finds its own.
    const [a, b, c] = all()
    const again = await keys([b, a, c], first.out)
    expect(again.keys).toEqual([first.keys[1], first.keys[0], first.keys[2]])
    expect(again.out).toHaveLength(3)
  })

  it('doesn’t mix up another account with the same last digits', async () => {
    const first = await keys([{ account: account('a'), hash: 'h1' }])
    const other = await keys([{ account: account('b'), hash: 'h2' }], first.out)
    expect(other.keys[0]).not.toBe(first.keys[0])
  })
})

describe('transactions without a reference', () => {
  it('numbers ones that look alike, across pages, with pending ones apart', async () => {
    fakeBank([
      [{ ...coffee, status: 'PDNG' }, { ...coffee, status: 'BOOK' }],
      [{ ...coffee, status: 'BOOK' }, { ...coffee, entry_reference: 'r9' }],
    ])
    const d = await register(OWNER)
    await link(d)
    const ids = (await read(d)).transactions.map((t) => t.id)
    const base = ids[1]
    expect(base).toMatch(/^[0-9a-f]{24}$/)
    expect(ids).toEqual([`${base}#p`, base, `${base}#2`, 'r9'])
  })
})
