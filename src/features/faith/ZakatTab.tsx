import { format } from 'date-fns'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock, Coins, Download, Loader2, Save } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { toast } from '../../components/Toast'
import { Button, Card, Chip, Field, Segmented, cx } from '../../components/ui'
import { db } from '../../db'
import { fromKey, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useNow, useOnline } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { parseAmount } from '../money/csv'
import { formatMoney } from '../money/format'
import { useRates } from '../money/fx'
import { useMoneyPrefs } from '../money/hooks'
import { balances, totals } from '../money/ious'
import { totalSaved } from '../money/savings'
import { Approx } from '../money/second'
import { countdownDays, hijriLabel, hijriOf, nextHijriAnniversary } from './calendar'
import { fetchMetalPrices } from './metals'
import { ReminderNote, ToggleLine } from './ReminderNote'
import {
  DEFAULT_ZAKAT,
  EMPTY_INPUTS,
  KARATS,
  NISAB_GOLD_GRAMS,
  NISAB_SILVER_GRAMS,
  ZAKAT_KEY,
  calculateZakat,
  type Karat,
  type ZakatInputs,
  type ZakatPrefs,
} from './zakat'
import { TabSkeleton } from '../help/Loading'

type NumKey = Exclude<keyof ZakatInputs, 'goldKarat' | 'basis'>
type Draft = Record<NumKey, string> & Pick<ZakatInputs, 'goldKarat' | 'basis'>

function toDraft(i: ZakatInputs | undefined): Draft {
  const v = { ...EMPTY_INPUTS, ...i }
  const s = (n: number) => (n ? String(n) : '')
  return {
    cash: s(v.cash),
    goldGrams: s(v.goldGrams),
    silverGrams: s(v.silverGrams),
    investments: s(v.investments),
    owedToYou: s(v.owedToYou),
    debts: s(v.debts),
    goldPrice: s(v.goldPrice),
    silverPrice: s(v.silverPrice),
    goldKarat: v.goldKarat,
    basis: v.basis,
  }
}

const num = (s: string) => {
  const n = parseAmount(s)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function fromDraft(d: Draft): ZakatInputs {
  return {
    cash: num(d.cash),
    goldGrams: num(d.goldGrams),
    goldKarat: d.goldKarat,
    silverGrams: num(d.silverGrams),
    investments: num(d.investments),
    owedToYou: num(d.owedToYou),
    debts: num(d.debts),
    goldPrice: num(d.goldPrice),
    silverPrice: num(d.silverPrice),
    basis: d.basis,
  }
}

/** The zakat calculator: what you own, the nisab, 2.5% due, and your yearly zakat date. */
export function ZakatTab() {
  const [prefs, update, loaded] = usePref<ZakatPrefs>(ZAKAT_KEY, DEFAULT_ZAKAT)
  const [money, , moneyLoaded] = useMoneyPrefs()
  if (!loaded || !moneyLoaded) return <TabSkeleton rows={4} header={false} />
  // Worked out in the main Money currency; a calculation saved in another one starts afresh.
  return <Calculator key={`${money.currency}-${prefs.savedAt ?? 0}`} prefs={prefs} update={update} currency={money.currency} />
}

function Calculator({ prefs, update, currency }: { prefs: ZakatPrefs; update: (p: Partial<ZakatPrefs>) => Promise<void>; currency: string }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(prefs.currency === currency ? prefs.inputs : undefined))
  const [pricesAt, setPricesAt] = useState<number | undefined>(prefs.currency === currency ? prefs.pricesAt : undefined)
  const [fetching, setFetching] = useState(false)
  const [priceError, setPriceError] = useState('')
  const online = useOnline()
  const inputs = useMemo(() => fromDraft(draft), [draft])
  const r = useMemo(() => calculateZakat(inputs), [inputs])
  const set = (k: keyof Draft, v: string) => setDraft((d) => ({ ...d, [k]: v }))

  // Prefill helpers: savings goals and IOUs, in the main currency.
  const rates = useRates(currency)
  const goals = useLiveQuery(() => db.savingsGoals.toArray(), [])
  const ious = useLiveQuery(() => db.ious.where('settled').equals(0).toArray(), [])
  const saved = goals ? totalSaved(goals, currency, rates).total : 0
  const owed = ious ? totals(balances(ious), currency) : { owedToMe: 0, iOwe: 0 }

  async function getPrices() {
    setFetching(true)
    setPriceError('')
    try {
      const p = await fetchMetalPrices(currency)
      setDraft((d) => ({ ...d, goldPrice: String(p.gold), silverPrice: String(p.silver) }))
      setPricesAt(p.at)
      haptic('success')
    } catch (e) {
      setPriceError(e instanceof Error ? e.message : 'Couldn’t get prices.')
    } finally {
      setFetching(false)
    }
  }

  async function save() {
    await update({ inputs, currency, savedAt: Date.now(), due: r.due, total: r.total, pricesAt })
    haptic('success')
    toast('Zakat calculation saved', { tone: 'success' })
  }

  const money = (n: number) => formatMoney(n, currency)
  const basisPrice = inputs.basis === 'gold' ? 'gold' : 'silver'

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_20rem] md:items-start">
      <div className="grid gap-4 md:sticky md:top-4 md:col-start-2 md:row-start-1">
        <section className="card p-4" aria-label="Zakat due">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Zakat due</p>
          <p className="text-3xl leading-tight font-bold tracking-tight tabular-nums">{r.due > 0 ? money(r.due) : r.nisab === null ? '—' : 'Nothing due'}</p>
          {r.due > 0 && <Approx amount={r.due} currency={currency} />}
          <dl className="mt-3 space-y-1 text-sm">
            <Line label="What you have, less debts" value={money(r.total)} />
            <Line
              label={`Nisab (${inputs.basis === 'gold' ? `${NISAB_GOLD_GRAMS} g gold` : `${NISAB_SILVER_GRAMS} g silver`})`}
              value={r.nisab === null ? 'Add a price' : money(r.nisab)}
            />
          </dl>
          <div className="mt-3">
            {r.nisab === null ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add the price of {basisPrice} to check the nisab.{r.wouldBe > 0 && ` 2.5% of what you have is ${money(r.wouldBe)}.`}
              </p>
            ) : (
              <Chip className={r.above ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}>
                {r.above ? 'Above the nisab: 2.5% is due' : 'Below the nisab: no zakat due'}
              </Chip>
            )}
          </div>
          <Button variant="primary" className="mt-4 w-full" onClick={() => void save()}>
            <Save size={15} /> Save this calculation
          </Button>
          {prefs.savedAt && (
            <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
              Last saved {format(prefs.savedAt, 'd MMM yyyy')}
              {prefs.currency && prefs.due !== undefined && `: ${prefs.due > 0 ? `${formatMoney(prefs.due, prefs.currency)} due` : 'nothing due'}`}
            </p>
          )}
        </section>
        <ZakatDateCard prefs={prefs} update={update} />
      </div>

      <div className="grid gap-4 md:col-start-1 md:row-start-1">
        <Card title="What you own" icon={<Coins size={16} className="text-amber-500" />}>
          <div className="space-y-4">
            <Money label="Cash, bank and savings" currency={currency} value={draft.cash} onChange={(v) => set('cash', v)}>
              {saved > 0 && <Use onClick={() => set('cash', String(saved))}>Use savings goals: {money(saved)}</Use>}
            </Money>
            <div className="grid grid-cols-[1fr_auto] items-end gap-3">
              <Field label="Gold (grams)">
                <input className="field tabular-nums" inputMode="decimal" value={draft.goldGrams} onChange={(e) => set('goldGrams', e.target.value)} placeholder="0" />
              </Field>
              <Field label="Purity">
                <select className="field" value={draft.goldKarat} onChange={(e) => setDraft((d) => ({ ...d, goldKarat: Number(e.target.value) as Karat }))}>
                  {KARATS.map((k) => (
                    <option key={k} value={k}>
                      {k}k
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Silver (grams)">
              <input className="field tabular-nums" inputMode="decimal" value={draft.silverGrams} onChange={(e) => set('silverGrams', e.target.value)} placeholder="0" />
            </Field>
            <Money label="Shares, funds and crypto" hint="What they’d sell for today." currency={currency} value={draft.investments} onChange={(v) => set('investments', v)} />
            <Money label="Money owed to you" hint="Only what you expect to get back." currency={currency} value={draft.owedToYou} onChange={(v) => set('owedToYou', v)}>
              {owed.owedToMe > 0 && <Use onClick={() => set('owedToYou', String(owed.owedToMe))}>Use IOUs: {money(owed.owedToMe)}</Use>}
            </Money>
            <Money label="Debts due now" hint="Bills and debts you have to pay now, not a whole mortgage." currency={currency} value={draft.debts} onChange={(v) => set('debts', v)}>
              {owed.iOwe > 0 && <Use onClick={() => set('debts', String(owed.iOwe))}>Use IOUs: {money(owed.iOwe)}</Use>}
            </Money>
          </div>
        </Card>

        <Card
          title="Prices and nisab"
          action={
            <Button size="sm" variant="ghost" className="-mr-2" disabled={fetching || !online} onClick={() => void getPrices()}>
              {fetching ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Today’s prices
            </Button>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 items-end gap-3">
              <Money label="24k gold, per g" currency={currency} value={draft.goldPrice} onChange={(v) => set('goldPrice', v)} />
              <Money label="Silver, per g" currency={currency} value={draft.silverPrice} onChange={(v) => set('silverPrice', v)} />
            </div>
            <p className={cx('text-xs', priceError ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>
              {priceError ||
                (pricesAt
                  ? `World prices from gold-api.com, ${format(pricesAt, 'd MMM, HH:mm')}. Jewellers’ prices differ, so change them if you like.`
                  : 'Tap Today’s prices for world prices, or type what a jeweller near you charges.')}
            </p>
            <div>
              <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">Nisab by</p>
              <Segmented
                value={draft.basis}
                onChange={(v) => setDraft((d) => ({ ...d, basis: v }))}
                options={[
                  { value: 'silver', label: `Silver (${NISAB_SILVER_GRAMS} g)` },
                  { value: 'gold', label: `Gold (${NISAB_GOLD_GRAMS} g)` },
                ]}
              />
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Silver gives a lower nisab, so it’s the more cautious choice many scholars suggest for cash. Follow your scholar if unsure.
              </p>
            </div>
          </div>
        </Card>
        <p className="px-1 text-xs text-slate-400 dark:text-slate-500">
          A guide, not a fatwa. Zakat is due on wealth held for a lunar year; ask a scholar about business assets, pensions or property.
        </p>
      </div>
    </div>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="shrink-0 font-medium tabular-nums">{value}</dd>
    </div>
  )
}

function Money({ label, hint, currency, value, onChange, children }: { label: string; hint?: string; currency: string; value: string; onChange: (v: string) => void; children?: ReactNode }) {
  return (
    <div>
      <Field label={`${label} (${currency})`} hint={hint}>
        <input className="field tabular-nums" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" />
      </Field>
      {children}
    </div>
  )
}

function Use({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={() => {
        haptic()
        onClick()
      }}
      className="mt-1 text-xs font-medium text-accent-600 dark:text-accent-400"
    >
      {children}
    </button>
  )
}

function ZakatDateCard({ prefs, update }: { prefs: ZakatPrefs; update: (p: Partial<ZakatPrefs>) => Promise<void> }) {
  const now = useNow(60_000)
  const today = todayKey(now)
  const next = useMemo(() => (prefs.date ? nextHijriAnniversary(prefs.date, fromKey(today)) : null), [prefs.date, today])
  const h = next ? hijriOf(fromKey(next)) : null
  return (
    <Card title="Your zakat date" icon={<CalendarClock size={16} className="text-violet-500" />}>
      <div className="space-y-3">
        <Field label="A day in your zakat year" hint="E.g. when your savings first reached the nisab. It comes round each Hijri year.">
          <input type="date" className="field" value={prefs.date ?? ''} max={today} onChange={(e) => void update({ date: e.target.value || undefined })} />
        </Field>
        {next && (
          <p className="text-sm">
            Next: <span className="font-semibold">{format(fromKey(next), 'EEE d MMM yyyy')}</span>
            {h && <span className="text-slate-500 dark:text-slate-400"> · {hijriLabel(h)}</span>}{' '}
            <span className="text-slate-500 dark:text-slate-400">({countdownDays(next, now)})</span>
          </p>
        )}
        {prefs.date && (
          <>
            <ToggleLine title="Remind me" desc="A week before and on the day" checked={prefs.remind} onChange={(v) => void update({ remind: v })} />
            <ReminderNote />
          </>
        )}
      </div>
    </Card>
  )
}
