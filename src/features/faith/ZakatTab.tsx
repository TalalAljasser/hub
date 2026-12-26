import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarClock, Coins, Download, Loader2, Save } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { toast } from '../../components/Toast'
import { Button, Card, Chip, Field, Segmented, cx } from '../../components/ui'
import { db } from '../../db'
import { formatDateFns, formatNumber, t } from '../../i18n'
import { tx } from '../../i18n/react'
import { formatClock, fromKey, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useNow, useOnline } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { parseTyped } from '../money/csv'
import { formatMoney, roundMoney } from '../money/format'
import { useRates } from '../money/fx'
import { useMoneyPrefs } from '../money/hooks'
import { balances, totalsIn } from '../money/ious'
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
  ZAKAT_RATE,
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

/** Something typed that isn't an amount ("12+5", "20 g"): it would count as nothing. */
const unreadable = (s: string) => !!s.trim() && !Number.isFinite(parseTyped(s))

const num = (s: string) => {
  const n = parseTyped(s)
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
  const bad = Object.entries(draft).some(([k, v]) => k !== 'basis' && unreadable(String(v)))
  const set = (k: keyof Draft, v: string) => setDraft((d) => ({ ...d, [k]: v }))

  // Prefill helpers: savings goals and IOUs, converted into the main currency.
  const rates = useRates(currency)
  const goals = useLiveQuery(() => db.savingsGoals.toArray(), [])
  const ious = useLiveQuery(() => db.ious.where('settled').equals(0).toArray(), [])
  const savings = totalSaved(goals ?? [], currency, rates)
  const saved = roundMoney(savings.total, currency)
  const owed = totalsIn(balances(ious ?? []), currency, rates)

  async function getPrices() {
    setFetching(true)
    setPriceError('')
    try {
      const p = await fetchMetalPrices(currency)
      setDraft((d) => ({ ...d, goldPrice: String(p.gold), silverPrice: String(p.silver) }))
      setPricesAt(p.at)
      haptic('success')
    } catch (e) {
      setPriceError(e instanceof Error ? e.message : t('Couldn’t get prices.'))
    } finally {
      setFetching(false)
    }
  }

  async function save() {
    await update({ inputs, currency, savedAt: Date.now(), due: r.due, total: r.total, pricesAt })
    haptic('success')
    toast(t('Zakat calculation saved'), { tone: 'success' })
  }

  const money = (n: number) => formatMoney(n, currency)
  const rate = formatNumber(ZAKAT_RATE, { style: 'percent', maximumFractionDigits: 1 })

  return (
    <div className="grid gap-4 md:grid-cols-[1fr_20rem] md:items-start">
      <div className="grid gap-4 md:sticky md:top-4 md:col-start-2 md:row-start-1">
        <section className="card p-4" aria-label={t('Zakat due')}>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('Zakat due')}</p>
          <p className="text-3xl leading-tight font-bold tracking-tight tabular-nums">{r.due > 0 ? money(r.due) : r.nisab === null ? '—' : t('Nothing due')}</p>
          {r.due > 0 && <Approx amount={r.due} currency={currency} />}
          <dl className="mt-3 space-y-1 text-sm">
            <Line label={t('What you have, less debts')} value={money(r.total)} />
            <Line
              label={inputs.basis === 'gold' ? t('Nisab ({grams} g gold)', { grams: NISAB_GOLD_GRAMS }) : t('Nisab ({grams} g silver)', { grams: NISAB_SILVER_GRAMS })}
              value={r.nisab === null ? t('Add a price') : money(r.nisab)}
            />
          </dl>
          <div className="mt-3">
            {r.nisab === null ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {inputs.basis === 'gold' ? t('Add the price of gold to check the nisab.') : t('Add the price of silver to check the nisab.')}
                {r.wouldBe > 0 && ` ${t('{rate} of what you have is {amount}.', { rate, amount: money(r.wouldBe) })}`}
              </p>
            ) : (
              <Chip className={r.above ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}>
                {r.above ? t('Above the nisab: {rate} is due', { rate }) : t('Below the nisab: no zakat due')}
              </Chip>
            )}
          </div>
          <Button variant="primary" className="mt-4 w-full" disabled={bad} onClick={() => void save()}>
            <Save size={15} /> {t('Save this calculation')}
          </Button>
          {prefs.savedAt && (
            <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
              {prefs.currency && prefs.due !== undefined
                ? prefs.due > 0
                  ? t('Last saved {date}: {amount} due', { date: formatDateFns(prefs.savedAt, 'd MMM yyyy'), amount: formatMoney(prefs.due, prefs.currency) })
                  : t('Last saved {date}: nothing due', { date: formatDateFns(prefs.savedAt, 'd MMM yyyy') })
                : t('Last saved {date}', { date: formatDateFns(prefs.savedAt, 'd MMM yyyy') })}
            </p>
          )}
        </section>
        <ZakatDateCard prefs={prefs} update={update} />
      </div>

      <div className="grid gap-4 md:col-start-1 md:row-start-1">
        <Card title={t('What you own')} icon={<Coins size={16} className="text-amber-500" />}>
          <div className="space-y-4">
            <Money label={t('Cash, bank and savings')} currency={currency} value={draft.cash} onChange={(v) => set('cash', v)}>
              {saved > 0 && <Use onClick={() => set('cash', String(saved))}>{t('Use savings goals: {amount}', { amount: money(saved) })}</Use>}
              <LeftOut count={savings.leftOut} />
            </Money>
            <div className="grid grid-cols-[1fr_auto] items-end gap-3">
              <Field label={t('Gold (grams)')}>
                <NumberInput value={draft.goldGrams} onChange={(v) => set('goldGrams', v)} />
              </Field>
              <Field label={t('Purity')}>
                <select className="field" value={draft.goldKarat} onChange={(e) => setDraft((d) => ({ ...d, goldKarat: Number(e.target.value) as Karat }))}>
                  {KARATS.map((k) => (
                    <option key={k} value={k}>
                      {t('{k}k', { k })}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label={t('Silver (grams)')}>
              <NumberInput value={draft.silverGrams} onChange={(v) => set('silverGrams', v)} />
            </Field>
            <Money label={t('Shares, funds and crypto')} hint={t('What they’d sell for today.')} currency={currency} value={draft.investments} onChange={(v) => set('investments', v)} />
            <Money label={t('Money owed to you')} hint={t('Only what you expect to get back.')} currency={currency} value={draft.owedToYou} onChange={(v) => set('owedToYou', v)}>
              {owed.owedToMe > 0 && <Use onClick={() => set('owedToYou', String(owed.owedToMe))}>{t('Use IOUs: {amount}', { amount: money(owed.owedToMe) })}</Use>}
              <LeftOut count={owed.leftOutOwedToMe} />
            </Money>
            <Money label={t('Debts due now')} hint={t('Bills and debts you have to pay now, not a whole mortgage.')} currency={currency} value={draft.debts} onChange={(v) => set('debts', v)}>
              {owed.iOwe > 0 && <Use onClick={() => set('debts', String(owed.iOwe))}>{t('Use IOUs: {amount}', { amount: money(owed.iOwe) })}</Use>}
              <LeftOut count={owed.leftOutIOwe} />
            </Money>
          </div>
        </Card>

        <Card
          title={t('Prices and nisab')}
          action={
            <Button size="sm" variant="ghost" className="-me-2" disabled={fetching || !online} onClick={() => void getPrices()}>
              {fetching ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} {t('Today’s prices')}
            </Button>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 items-end gap-3">
              <Money label={t('24k gold, per g')} currency={currency} value={draft.goldPrice} onChange={(v) => set('goldPrice', v)} />
              <Money label={t('Silver, per g')} currency={currency} value={draft.silverPrice} onChange={(v) => set('silverPrice', v)} />
            </div>
            <p className={cx('text-xs', priceError ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>
              {priceError ||
                (pricesAt
                  ? t('World prices from gold-api.com, {date}, {time}. Jewellers’ prices differ, so change them if you like.', { date: formatDateFns(pricesAt, 'd MMM'), time: formatClock(new Date(pricesAt)) })
                  : t('Tap Today’s prices for world prices, or type what a jeweller near you charges.'))}
            </p>
            <div>
              <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t('Nisab by')}</p>
              <Segmented
                value={draft.basis}
                onChange={(v) => setDraft((d) => ({ ...d, basis: v }))}
                options={[
                  { value: 'silver', label: t('Silver ({grams} g)', { grams: NISAB_SILVER_GRAMS }) },
                  { value: 'gold', label: t('Gold ({grams} g)', { grams: NISAB_GOLD_GRAMS }) },
                ]}
              />
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {t('Silver gives a lower nisab, so it’s the more cautious choice many scholars suggest for cash. Follow your scholar if unsure.')}
              </p>
            </div>
          </div>
        </Card>
        <p className="px-1 text-xs text-slate-400 dark:text-slate-500">
          {t('A guide, not a fatwa. Zakat is due on wealth held for a lunar year; ask a scholar about business assets, pensions or property.')}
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

function NumberInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const bad = unreadable(value)
  return (
    <>
      <input className="field tabular-nums" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0" aria-invalid={bad || undefined} />
      {bad && <span className="mt-1 block text-xs text-rose-600 dark:text-rose-400">{t('Type just the number.')}</span>}
    </>
  )
}

function Money({ label, hint, currency, value, onChange, children }: { label: string; hint?: string; currency: string; value: string; onChange: (v: string) => void; children?: ReactNode }) {
  return (
    <div>
      <Field label={`${label} (${currency})`} hint={hint}>
        <NumberInput value={value} onChange={onChange} />
      </Field>
      {children}
    </div>
  )
}

/** Under a prefill button: what it couldn't include. */
function LeftOut({ count }: { count: number }) {
  if (!count) return null
  return <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{t('{count} in other currencies left out (no exchange rate yet).', { count })}</p>
}

function Use({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    // The 44px touch area reaches down, not up, where it would take taps meant for the field.
    <button
      type="button"
      onClick={() => {
        haptic()
        onClick()
      }}
      className="relative tap-target before:-top-1! before:-bottom-6! mt-1 text-xs font-medium text-accent-600 dark:text-accent-400"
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
    <Card title={t('Your zakat date')} icon={<CalendarClock size={16} className="text-violet-500" />}>
      <div className="space-y-3">
        <Field label={t('A day in your zakat year')} hint={t('E.g. when your savings first reached the nisab. It comes round each Hijri year.')}>
          <input type="date" className="field" value={prefs.date ?? ''} max={today} onChange={(e) => void update({ date: e.target.value || undefined })} />
        </Field>
        {next && (
          <p className="text-sm">
            {tx('Next: {date}', { date: <span className="font-semibold">{formatDateFns(fromKey(next), 'EEE d MMM yyyy')}</span> })}
            {h && <span className="text-slate-500 dark:text-slate-400"> · {hijriLabel(h)}</span>}{' '}
            <span className="text-slate-500 dark:text-slate-400">({countdownDays(next, now)})</span>
          </p>
        )}
        {prefs.date && (
          <>
            <ToggleLine title={t('Remind me')} desc={t('A week before and on the day')} checked={prefs.remind} onChange={(v) => void update({ remind: v })} />
            <ReminderNote />
          </>
        )}
      </div>
    </Card>
  )
}
