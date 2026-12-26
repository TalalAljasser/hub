import { Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, Field, Segmented, Sheet, Toggle } from '../../components/ui'
import { t, tn } from '../../i18n'
import { todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { MoneyPrefs } from '../../lib/prefs'
import { useProfile } from '../../lib/profile'
import type { IOU } from '../../types'
import { categoryLabel, guessCategory } from './categories'
import { parseTyped } from './csv'
import { currencyOptions, formatMoney, roundMoney } from './format'
import { ME, personKey, splitBill, type PersonBalance } from './ious'
import { addIous, personNamed, settle, usePeople } from './iouStore'

const PEOPLE_LIST = 'hub-iou-people'

function PeopleList() {
  const people = usePeople()
  return (
    <datalist id={PEOPLE_LIST}>
      {people.map((p) => (
        <option key={p.id} value={p.name} />
      ))}
    </datalist>
  )
}

function CurrencySelect({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const [profile] = useProfile()
  const options = currencyOptions(value)
  const second = profile.secondCurrency?.toUpperCase()
  if (second && !options.includes(second)) options.push(second)
  return (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  )
}

/* ---------- One IOU ---------- */

export function AddIouSheet({ prefs, now, onClose }: { prefs: MoneyPrefs; now: Date; onClose: () => void }) {
  const people = usePeople()
  const [direction, setDirection] = useState<IOU['direction']>('theyOwe')
  const [person, setPerson] = useState('')
  const [text, setText] = useState('')
  const [currency, setCurrency] = useState(prefs.currency)
  const [note, setNote] = useState('')
  const [date, setDate] = useState(todayKey(now))
  const amount = Math.abs(parseTyped(text))
  const valid = !!person.trim() && Number.isFinite(amount) && amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date)

  async function save() {
    if (!valid) return
    const v = roundMoney(amount, currency)
    await addIous([{ person, personId: personNamed(people, person)?.id, amount: v, currency, direction, date, note: note.trim() }])
    haptic('success')
    toast(
      direction === 'theyOwe'
        ? t('{name} owes you {amount}', { name: person.trim(), amount: formatMoney(v, currency) })
        : t('You owe {name} {amount}', { name: person.trim(), amount: formatMoney(v, currency) }),
      { tone: 'success' },
    )
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Add an IOU')}
      footer={
        <>
          <span />
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={!valid}>
              {t('Save')}
            </Button>
          </div>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <Segmented
          value={direction}
          onChange={setDirection}
          options={[
            { value: 'theyOwe', label: t('They owe me') },
            { value: 'iOwe', label: t('I owe them') },
          ]}
        />
        <Field label={t('Who')}>
          <input className="field" value={person} onChange={(e) => setPerson(e.target.value)} list={PEOPLE_LIST} placeholder={t('A name')} autoFocus maxLength={60} />
          <PeopleList />
        </Field>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label={t('Amount')}>
            <input className="field text-base font-semibold tabular-nums" value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" placeholder="0.00" />
          </Field>
          <Field label={t('Currency')}>
            <CurrencySelect value={currency} onChange={setCurrency} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('What for (optional)')}>
            <input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. Cinema')} maxLength={80} />
          </Field>
          <Field label={t('Date')}>
            <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <button type="submit" hidden />
      </form>
    </Sheet>
  )
}

/* ---------- Split a bill ---------- */

export function SplitSheet({ prefs, now, onClose }: { prefs: MoneyPrefs; now: Date; onClose: () => void }) {
  const people = usePeople()
  const [note, setNote] = useState('')
  const [text, setText] = useState('')
  const [currency, setCurrency] = useState(prefs.currency)
  const [date, setDate] = useState(todayKey(now))
  const [others, setOthers] = useState<string[]>([])
  const [name, setName] = useState('')
  const [includeMe, setIncludeMe] = useState(true)
  const [paidBy, setPaidBy] = useState(ME)
  const [logShare, setLogShare] = useState(true)
  const total = Math.abs(parseTyped(text))
  const payer = paidBy === ME || others.includes(paidBy) ? paidBy : ME
  const result = useMemo(
    () => (Number.isFinite(total) && total > 0 ? splitBill({ total, currency, others, includeMe, paidBy: payer }) : null),
    [total, currency, others, includeMe, payer],
  )
  const valid = !!result && others.length > 0 && result.ious.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date)

  function addName() {
    const n = name.trim()
    if (!n) return
    if (!others.some((o) => personKey(o) === personKey(n))) setOthers([...others, personNamed(people, n)?.name ?? n])
    setName('')
    haptic()
  }

  async function save() {
    if (!valid || !result) return
    const what = note.trim()
    await addIous(
      result.ious.map((i) => ({ person: i.person, personId: personNamed(people, i.person)?.id, amount: i.amount, currency, direction: i.direction, date, note: what })),
      payer !== ME && includeMe && logShare && result.myShare > 0
        ? {
            amount: result.myShare,
            currency,
            category: guessCategory(what, prefs.categories),
            note: what ? t('{what} (my share)', { what }) : t('My share, paid by {name}', { name: payer }),
            date,
            source: 'manual',
          }
        : undefined,
    )
    haptic('success')
    toast(
      payer === ME
        ? tn(result.ious.length, 'Split {amount}: {n} person owes you', 'Split {amount}: {n} people owe you', { amount: formatMoney(total, currency) })
        : t('You owe {name} {amount}', { name: payer, amount: formatMoney(result.myShare, currency) }),
      { tone: 'success' },
    )
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Split a bill')}
      footer={
        <>
          <span />
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" onClick={() => void save()} disabled={!valid}>
              {t('Save')}
            </Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t('What for')}>
          <input className="field" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. Pizza night')} maxLength={80} autoFocus />
        </Field>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label={t('Total')}>
            <input className="field text-base font-semibold tabular-nums" value={text} onChange={(e) => setText(e.target.value)} inputMode="decimal" placeholder="0.00" />
          </Field>
          <Field label={t('Currency')}>
            <CurrencySelect value={currency} onChange={setCurrency} />
          </Field>
        </div>

        <div>
          <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t('Split with')}</p>
          {others.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-1.5">
              {others.map((o) => (
                <li key={o} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 ps-3 pe-1 text-sm dark:bg-slate-800">
                  {o}
                  <button
                    type="button"
                    aria-label={t('Remove {name}', { name: o })}
                    onClick={() => setOthers(others.filter((x) => x !== o))}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    <X size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              addName()
            }}
          >
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} list={PEOPLE_LIST} placeholder={t('Add a name')} aria-label={t('Add a person')} maxLength={60} />
            <Button type="submit" disabled={!name.trim()}>
              <Plus size={15} /> {t('Add')}
            </Button>
          </form>
          <PeopleList />
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">{t('I had a share too')}</span>
          <Toggle label={t('I had a share too')} checked={includeMe} onChange={setIncludeMe} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Who paid')}>
            <select className="field" value={payer} onChange={(e) => setPaidBy(e.target.value)}>
              <option value={ME}>{t('Me')}</option>
              {others.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Date')}>
            <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>

        {result && others.length > 0 && (
          <div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/50">
            <p className="text-slate-500 dark:text-slate-400">
              {result.shares
                .map((s) => (s.person === ME ? t('You {amount}', { amount: formatMoney(s.amount, currency) }) : `${s.person} ${formatMoney(s.amount, currency)}`))
                .join(' · ')}
            </p>
            <ul className="mt-1.5 space-y-0.5 font-medium">
              {result.ious.map((i) => (
                <li key={i.person}>
                  {i.direction === 'theyOwe'
                    ? t('{name} owes you {amount}', { name: i.person, amount: formatMoney(i.amount, currency) })
                    : t('You owe {name} {amount}', { name: i.person, amount: formatMoney(i.amount, currency) })}
                </li>
              ))}
              {!result.ious.length && <li className="font-normal text-slate-500 dark:text-slate-400">{t('Nothing for you to track here.')}</li>}
            </ul>
          </div>
        )}

        {payer !== ME && includeMe && result && result.myShare > 0 ? (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">{t('Add my share to spending')}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('{amount} under {category}', { amount: formatMoney(result.myShare, currency), category: categoryLabel(guessCategory(note, prefs.categories)) })}
              </p>
            </div>
            <Toggle label={t('Add my share to spending')} checked={logShare} onChange={setLogShare} />
          </div>
        ) : (
          payer === ME && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t('What you paid stays in Spending as one payment. When they pay you back, settle up and add it as money in.')}
            </p>
          )
        )}
      </div>
    </Sheet>
  )
}

/* ---------- Settle up ---------- */

export function SettleSheet({ balance: b, now, onClose }: { balance: PersonBalance; now: Date; onClose: () => void }) {
  const owedToMe = b.nets.filter((n) => n.net > 0)
  const canLog = owedToMe.length === 1
  const [logIn, setLogIn] = useState(false)

  async function run() {
    const m = owedToMe[0]
    await settle(
      b.items.map((i) => i.id),
      b.name,
      canLog && logIn ? { amount: m.net, currency: m.currency, date: todayKey(now) } : undefined,
    )
    onClose()
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Settle up with {name}', { name: b.name })}
      footer={
        <>
          <span />
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              {t('Cancel')}
            </Button>
            <Button variant="primary" onClick={() => void run()}>
              {t('Settle up')}
            </Button>
          </div>
        </>
      }
    >
      <div className="space-y-4">
        <ul className="space-y-1 text-lg font-semibold tabular-nums">
          {b.nets
            .filter((n) => n.net !== 0)
            .map((n) => (
              <li key={n.currency} className={n.net > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                {n.net > 0
                  ? t('{name} pays you {amount}', { name: b.name, amount: formatMoney(n.net, n.currency) })
                  : t('You pay {name} {amount}', { name: b.name, amount: formatMoney(-n.net, n.currency) })}
              </li>
            ))}
          {b.nets.every((n) => n.net === 0) && <li className="text-slate-500 dark:text-slate-400">{t('You’re all square.')}</li>}
        </ul>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {tn(b.items.length, 'Marks their IOU as settled.', 'Marks all {n} of their IOUs as settled.')}
        </p>
        {canLog && (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">{t('Add it to money in')}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t('Useful when you paid the whole bill and it’s in your spending.')}</p>
            </div>
            <Toggle label={t('Add it to money in')} checked={logIn} onChange={setLogIn} />
          </div>
        )}
      </div>
    </Sheet>
  )
}
