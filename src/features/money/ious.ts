import type { IOU } from '../../types'
import { minorUnits, round, roundMoney } from './format'
import { convert, type FxRates } from './fx'

/** Who "me" is in a split. */
export const ME = 'me'

/**
 * `total` split `n` ways in the currency's smallest unit (pennies, fils, yen), adding
 * to exactly `total`: any leftover units go to the first shares. £10 / 3 → 3.34, 3.33, 3.33.
 */
export function splitEvenly(total: number, n: number, currency: string): number[] {
  if (n <= 0) return []
  const f = 10 ** minorUnits(currency)
  const units = Math.round(Math.abs(total) * f)
  const base = Math.floor(units / n)
  const extra = units - base * n
  return Array.from({ length: n }, (_, i) => (base + (i < extra ? 1 : 0)) / f)
}

export interface SplitInput {
  total: number
  currency: string
  /** Everyone else sharing the bill (names) */
  others: string[]
  /** Whether you had a share too */
  includeMe: boolean
  /** ME, or the name of whoever paid (one of `others`) */
  paidBy: string
}

export interface SplitResult {
  /** Each person's share, you first (as ME) when included */
  shares: { person: string; amount: number }[]
  /** Your share (0 when you weren't in it) */
  myShare: number
  /** IOUs to save: who owes whom */
  ious: { person: string; amount: number; direction: IOU['direction'] }[]
}

/**
 * Split a bill equally. If you paid, everyone else owes you their share; if someone
 * else paid, you owe them yours (what others owe them is between them).
 */
export function splitBill(input: SplitInput): SplitResult {
  const others = input.others.map((p) => p.trim()).filter(Boolean)
  const people = [...(input.includeMe ? [ME] : []), ...others]
  const amounts = splitEvenly(input.total, people.length, input.currency)
  const shares = people.map((person, i) => ({ person, amount: amounts[i] }))
  const myShare = input.includeMe ? amounts[0] : 0
  let ious: SplitResult['ious'] = []
  if (input.paidBy === ME) {
    ious = shares.filter((s) => s.person !== ME && s.amount > 0).map((s) => ({ person: s.person, amount: s.amount, direction: 'theyOwe' as const }))
  } else if (input.includeMe && myShare > 0 && others.includes(input.paidBy.trim())) {
    ious = [{ person: input.paidBy.trim(), amount: myShare, direction: 'iOwe' }]
  }
  return { shares, myShare, ious }
}

export const personKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ')

/** Signed: positive = they owe you, negative = you owe them. */
export const signed = (i: Pick<IOU, 'amount' | 'direction'>) => (i.direction === 'theyOwe' ? i.amount : -i.amount)

export interface PersonBalance {
  key: string
  name: string
  personId?: string
  /** Net per currency: positive = they owe you */
  nets: { currency: string; net: number }[]
  /** Their open IOUs, newest first */
  items: IOU[]
}

/** Open IOUs grouped by person, with what's owed each way netted off (per currency). */
export function balances(ious: IOU[]): PersonBalance[] {
  const by = new Map<string, PersonBalance & { sums: Map<string, number> }>()
  for (const i of ious) {
    if (i.settled) continue
    const key = personKey(i.person)
    if (!key) continue
    const b = by.get(key) ?? { key, name: i.person.trim(), nets: [], items: [], sums: new Map<string, number>() }
    if (i.personId) b.personId = i.personId
    b.items.push(i)
    b.sums.set(i.currency, (b.sums.get(i.currency) ?? 0) + signed(i))
    by.set(key, b)
  }
  return [...by.values()]
    .map(({ sums, ...b }) => ({
      ...b,
      nets: [...sums.entries()].map(([currency, net]) => ({ currency, net: round(net) })).sort((a, z) => Math.abs(z.net) - Math.abs(a.net)),
      items: b.items.sort((a, z) => z.date.localeCompare(a.date) || z.createdAt - a.createdAt),
    }))
    .sort((a, z) => Math.abs(z.nets[0]?.net ?? 0) - Math.abs(a.nets[0]?.net ?? 0) || a.name.localeCompare(z.name))
}

/** Owed to you and owed by you in one currency, across everyone (after netting per person). */
export function totals(list: PersonBalance[], currency: string): { owedToMe: number; iOwe: number } {
  let owedToMe = 0
  let iOwe = 0
  for (const b of list) {
    const n = b.nets.find((x) => x.currency === currency)?.net ?? 0
    if (n > 0) owedToMe += n
    else iOwe -= n
  }
  return { owedToMe: round(owedToMe), iOwe: round(iOwe) }
}

/**
 * totals() across every currency, converted into `currency`. Balances with no
 * exchange rate are counted in leftOut…, never silently dropped.
 */
export function totalsIn(
  list: PersonBalance[],
  currency: string,
  rates?: FxRates | null,
): { owedToMe: number; iOwe: number; leftOutOwedToMe: number; leftOutIOwe: number } {
  const out = { owedToMe: 0, iOwe: 0, leftOutOwedToMe: 0, leftOutIOwe: 0 }
  for (const c of new Set(list.flatMap((b) => b.nets.map((n) => n.currency)))) {
    const sum = totals(list, c)
    const count = (sign: number) => list.filter((b) => b.nets.some((n) => n.currency === c && n.net * sign > 0)).length
    for (const [side, left, sign] of [['owedToMe', 'leftOutOwedToMe', 1], ['iOwe', 'leftOutIOwe', -1]] as const) {
      if (!sum[side]) continue
      const v = c === currency ? sum[side] : convert(sum[side], c, currency, rates)
      if (v === null) out[left] += count(sign)
      else out[side] += v
    }
  }
  return { ...out, owedToMe: roundMoney(out.owedToMe, currency), iOwe: roundMoney(out.iOwe, currency) }
}
