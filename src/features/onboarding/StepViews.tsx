import { useObservable } from 'dexie-react-hooks'
import { Check, Cloud, ExternalLink, FileText, GraduationCap, Loader2, MapPin, Moon, Music, ShieldCheck, Sparkles, Wallet } from 'lucide-react'
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { Button, Toggle, cx } from '../../components/ui'
import { APP_NAME, PRIVACY_URL, TERMS_URL } from '../../config'
import { SYNC_URL, db } from '../../db'
import { LANG, msg, t } from '../../i18n'
import type { MusicApp } from '../../lib/profile'
import { platform } from '../../platform'
import { MUSIC_SERVICES, SERVICE_NAME } from '../connect/music'
import { countryName } from '../profile/countries'
import { CurrencySelect } from '../profile/CurrencySelect'
import { guessHome } from '../profile/location'
import { PlacePicker } from '../profile/PlacePicker'
import { placeLabel, type Place } from '../profile/places'
import { ThemePicker, type ThemeProps } from '../profile/ThemePicker'
import { welcomeLine, type HealthChoice } from './steps'

/** What first-run setup has been told so far. */
export interface Draft {
  name: string
  place: Place | null
  /** A city typed by hand (no coordinates) */
  manual: { city: string; country: string } | null
  faith: boolean
  student: boolean
  health: HealthChoice
  music: MusicApp
  currency: string
  /** Picked at the money step: no suggestion replaces it */
  currencyPicked?: boolean
  /** The country of the "Looks like you’re in" guess, for the money step if no place is chosen */
  guessedCountry?: string
  second: string
  /** Ticked "I'm 13 or older and agree" */
  agreed: boolean
}

interface StepProps {
  draft: Draft
  update: (patch: Partial<Draft>) => void
}

function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-6 pt-4">
      <h1 className="text-[28px] leading-tight font-bold tracking-tight">{children}</h1>
      {sub && <p className="mt-2 text-[15px] text-slate-500 dark:text-slate-400">{sub}</p>}
    </div>
  )
}

/** A row of big choices, one picked. */
function Choices<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => {
            platform.haptic()
            onChange(o.value)
          }}
          className={cx(
            'flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-start text-sm font-medium transition active:scale-[0.98]',
            value === o.value
              ? 'border-accent-500 bg-accent-50 text-accent-800 ring-2 ring-accent-500/20 dark:bg-accent-500/10 dark:text-accent-200'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700',
          )}
        >
          {o.label}
          {value === o.value && <Check size={16} className="shrink-0" />}
        </button>
      ))}
    </div>
  )
}

/** A link that opens outside the app (the legal pages). */
function OutLink({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-medium transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
    >
      <span className="shrink-0 text-accent-600 dark:text-accent-400">{icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
      <ExternalLink size={16} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
    </a>
  )
}

/* ---------- Welcome ---------- */

export function WelcomeStep() {
  return (
    <div className="flex min-h-[60dvh] flex-col justify-center text-center">
      <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="mx-auto mb-6 h-20 w-20 shrink-0 rounded-[22px] shadow-lg shadow-slate-900/10" />
      <h1 className="text-[32px] leading-tight font-bold tracking-tight">{t('Welcome to {app}', { app: APP_NAME })}</h1>
      <p className="mx-auto mt-3 max-w-sm text-[15px] text-slate-500 dark:text-slate-400">
        {t('Tasks, calendar, habits, money and the rest of life in one place. It works offline, and your things stay on your device unless you choose to sync.')}
      </p>
      <p className="mt-2 text-sm text-slate-400">{t('A few quick questions to make it yours. You can skip any of them.')}</p>
      {SYNC_URL && <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">{t('Already using it on another device? You can sign in on the next screen.')}</p>}
    </div>
  )
}

/* ---------- Account (sync) ---------- */

/** Create an account or sign in (both the same: an email address and a one-time code). Skippable. */
export function AccountStep({ afterSignIn }: { afterSignIn: () => Promise<void> }) {
  const user = useObservable(db.cloud.currentUser)
  const signedIn = !!user?.isLoggedIn
  const [state, setState] = useState<'idle' | 'signing' | 'syncing'>('idle')
  const [error, setError] = useState('')

  async function signIn() {
    platform.haptic()
    setError('')
    setState('signing')
    try {
      await db.cloud.login()
      if (!db.cloud.currentUser.value?.isLoggedIn) return
      setState('syncing')
      await afterSignIn()
    } catch (e) {
      const text = e instanceof Error ? e.message : t('Couldn’t sign in.')
      if (!/cancel/i.test(text)) setError(text)
    } finally {
      setState('idle')
    }
  }

  return (
    <>
      <Title sub={t('With an account, your tasks, calendar, money and the rest stay the same on your phone, tablet and computer.')}>{t('Use {app} on all your devices', { app: APP_NAME })}</Title>
      {signedIn ? (
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-accent-500/40 bg-accent-50 px-3 py-3 dark:bg-accent-500/10">
          <Check size={18} className="shrink-0 text-accent-600 dark:text-accent-400" />
          <span className="min-w-0 flex-1 text-sm font-medium break-words">{user?.email ? t('Signed in as {email}.', { email: user.email }) : t('You’re signed in.')}</span>
        </div>
      ) : (
        <Button variant="primary" className="mb-5 w-full py-3 text-base" onClick={() => void signIn()} disabled={state !== 'idle'}>
          {state === 'idle' ? <Cloud size={18} /> : <Loader2 size={18} className="animate-spin" />}
          {state === 'syncing' ? t('Getting your things…') : state === 'signing' ? t('Signing in…') : t('Create an account or sign in')}
        </Button>
      )}
      {error && <p className="mb-4 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      <ul className="space-y-3">
        {[
          t('You sign in with your email address and a one-time code. There’s no password to remember.'),
          t('Already use it on another device? Sign in with the same email address and your things come straight here.'),
          t('Rather not? Skip this. Everything stays on this device, and you can sign in later in Settings → Sync & account.'),
        ].map((line) => (
          <li key={line} className="flex gap-3 text-[15px] text-slate-600 dark:text-slate-300">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-500" />
            {line}
          </li>
        ))}
      </ul>
      <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">{t('Your email address is only used to sign you in and keep your devices in sync.')}</p>
      <a className="mt-1 inline-block text-xs font-medium text-accent-700 underline-offset-2 hover:underline dark:text-accent-400" href={PRIVACY_URL} target="_blank" rel="noreferrer">
        {t('Read the privacy policy')}
      </a>
    </>
  )
}

/* ---------- Name ---------- */

export function NameStep({ draft, update, onEnter }: StepProps & { onEnter: () => void }) {
  return (
    <>
      <Title sub={t('For greetings and signing your emails. You can leave it empty.')}>{t('What should we call you?')}</Title>
      <input
        className="field py-3 text-lg"
        autoFocus
        autoComplete="given-name"
        enterKeyHint="next"
        value={draft.name}
        onChange={(e) => update({ name: e.target.value })}
        onKeyDown={(e) => e.key === 'Enter' && onEnter()}
        placeholder={t('First name is fine')}
        aria-label={t('Your name')}
      />
      {draft.name.trim() && <p className="animate-fade mt-3 text-sm text-slate-500 dark:text-slate-400">{welcomeLine(draft.name)}</p>}
    </>
  )
}

/* ---------- Where you live ---------- */

export function PlaceStep({ draft, update }: StepProps) {
  const chosen = draft.place ?? (draft.manual ? { name: draft.manual.city, country: draft.manual.country } : null)
  const [guess, setGuess] = useState<Place | null>(null)
  // Guess once, when the step opens with nothing chosen yet.
  const [needGuess] = useState(!chosen)
  const [guessing, setGuessing] = useState(needGuess)
  // Kept for the money step, in case no place gets chosen.
  const noteGuess = useEffectEvent((g: Place) => update({ guessedCountry: g.country }))

  useEffect(() => {
    if (!needGuess) return
    let live = true
    guessHome()
      .then((g) => {
        if (!live) return
        setGuess(g)
        if (g) noteGuess(g)
      })
      .catch(() => {})
      .finally(() => live && setGuessing(false))
    return () => {
      live = false
    }
  }, [needGuess])

  return (
    <>
      <Title
        sub={
          draft.faith
            ? t('For weather, rain alerts, prayer times and local extras. Only a rounded location ever leaves your device.')
            : t('For weather, rain alerts and local extras. Only a rounded location ever leaves your device.')
        }
      >
        {t('Where do you live?')}
      </Title>
      {chosen ? (
        <div className="mb-5 flex items-center gap-3 rounded-xl border border-accent-500/40 bg-accent-50 px-3 py-3 dark:bg-accent-500/10">
          <MapPin size={18} className="shrink-0 text-accent-600 dark:text-accent-400" />
          <span className="min-w-0 flex-1 text-sm font-medium">{draft.place ? placeLabel(draft.place) : [chosen.name, countryName(chosen.country)].filter(Boolean).join(LANG === 'ar' ? '، ' : ', ')}</span>
          <Check size={18} className="shrink-0 text-accent-600 dark:text-accent-400" />
        </div>
      ) : guessing ? (
        <p className="mb-5 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 size={14} className="animate-spin" /> {t('Finding where you are…')}
        </p>
      ) : (
        guess && (
          <div className="mb-5 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-sm text-slate-500 dark:text-slate-400">{t('Looks like you’re in')}</p>
            <p className="mt-0.5 font-semibold">{placeLabel(guess)}</p>
            <Button
              variant="primary"
              size="sm"
              className="mt-3"
              onClick={() => {
                platform.haptic()
                update({ place: guess, manual: null })
              }}
            >
              <Check size={14} /> {t('Yes, that’s right')}
            </Button>
          </div>
        )
      )}
      <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{chosen || guess ? t('Somewhere else?') : t('Find your city')}</p>
      <PlacePicker current={draft.place ?? guess} onPick={(place) => update({ place, manual: null })} onManual={(city, country) => update({ manual: { city: city.trim(), country }, place: null })} />
    </>
  )
}

/* ---------- What's in Hub ---------- */

/** Brand names stay as they are; the rest are msg() text, translated where they're shown. */
const HEALTH: { value: HealthChoice; label: string }[] = [
  { value: 'whoop', label: 'Whoop' },
  { value: 'apple', label: 'Apple Health' },
  { value: 'both', label: msg('Both') },
  { value: 'neither', label: msg('Neither') },
]

const MUSIC: { value: MusicApp; label: string }[] = [...MUSIC_SERVICES.map((s) => ({ value: s as MusicApp, label: SERVICE_NAME[s] })), { value: 'none', label: msg('None') }]

function SectionSwitch({ icon, title, desc, on, onChange }: { icon: ReactNode; title: string; desc: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-3 dark:border-slate-800 dark:bg-slate-900">
      <span className="shrink-0 text-white">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">{desc}</span>
      </span>
      <Toggle
        label={title}
        checked={on}
        onChange={(v) => {
          platform.haptic()
          onChange(v)
        }}
      />
    </div>
  )
}

export function SectionsStep({ draft, update }: StepProps) {
  return (
    <>
      <Title sub={t('Tasks, calendar, ideas, money, health and life are always there. Turn on any extras you want; you can change them any time in Settings.')}>{t('What do you want in {app}?', { app: APP_NAME })}</Title>
      <div className="space-y-2.5">
        <SectionSwitch
          icon={
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500">
              <Moon size={18} />
            </span>
          }
          title={t('Faith')}
          desc={t('Islam: prayer times, Qibla, Quran, adhkar and fasting. More faiths are coming.')}
          on={draft.faith}
          onChange={(faith) => update({ faith })}
        />
        <SectionSwitch
          icon={
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500">
              <GraduationCap size={18} />
            </span>
          }
          title={t('School')}
          desc={t('Courses, timetable, exams, grades and a study timer.')}
          on={draft.student}
          onChange={(student) => update({ student })}
        />
      </div>
      <h2 className="mt-7 mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <Sparkles size={15} className="text-rose-500" /> {t('Health numbers from')}
      </h2>
      <Choices label={t('Health numbers from')} value={draft.health} onChange={(health) => update({ health })} options={HEALTH.map((o) => ({ ...o, label: t(o.label) }))} />
      <h2 className="mt-7 mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <Music size={15} className="text-red-500" /> {t('Your music app')}
      </h2>
      <Choices label={t('Music app')} value={draft.music} onChange={(music) => update({ music })} options={MUSIC.map((o) => ({ ...o, label: o.value === 'none' ? t(o.label) : o.label }))} />
      <p className="mt-2 text-xs text-slate-400">{t('Your playlists show as one-tap buttons on the hub and open in this app.')}</p>
    </>
  )
}

/* ---------- Money ---------- */

export function MoneyStep({ draft, update }: StepProps) {
  return (
    <>
      <Title sub={t('Totals and budgets use your main currency. Spending in other currencies is kept as it was, never converted.')}>{t('Money')}</Title>
      <label className="block">
        <span className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold">
          <Wallet size={15} className="text-emerald-500" /> {t('Main currency')}
        </span>
        <CurrencySelect label={t('Main currency')} value={draft.currency} onChange={(currency) => update({ currency, currencyPicked: true })} />
      </label>
      <label className="mt-6 block">
        <span className="mb-1.5 block text-sm font-semibold">{t('Second currency (optional)')}</span>
        <CurrencySelect label={t('Second currency')} none={t('None')} value={draft.second} onChange={(second) => update({ second })} />
        <span className="mt-1.5 block text-xs text-slate-400">{t('Handy if you live in one country and are paid, or study, in another.')}</span>
      </label>
    </>
  )
}

/* ---------- Look ---------- */

export function LookStep(theme: ThemeProps) {
  return (
    <>
      <Title sub={t('You’ll see it change as you pick.')}>{t('Choose a look')}</Title>
      <ThemePicker {...theme} />
    </>
  )
}

/* ---------- Agree ---------- */

/** The Terms of use and Privacy policy, and "I'm 13 or older and agree": needed to finish. */
export function AgreeStep({ draft, update }: StepProps) {
  return (
    <>
      <Title sub={t('Please read how the app works and how your data is looked after.')}>{t('One last thing')}</Title>
      <div className="space-y-2.5">
        <OutLink href={TERMS_URL} icon={<FileText size={18} />}>
          {t('Terms of use')}
        </OutLink>
        <OutLink href={PRIVACY_URL} icon={<ShieldCheck size={18} />}>
          {t('Privacy policy')}
        </OutLink>
      </div>
      <label
        className={cx(
          'mt-6 flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-3 transition',
          draft.agreed ? 'border-accent-500 bg-accent-50 ring-2 ring-accent-500/20 dark:bg-accent-500/10' : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900',
        )}
      >
        <input
          type="checkbox"
          className="mt-0.5 h-5 w-5 shrink-0 accent-accent-600"
          checked={draft.agreed}
          onChange={(e) => {
            platform.haptic()
            update({ agreed: e.target.checked })
          }}
        />
        <span className="text-[15px]">{t('I’m 13 or older, and I agree to the Terms of use and the Privacy policy.')}</span>
      </label>
    </>
  )
}

/* ---------- Done ---------- */

export function DoneStep({ name }: { name: string }) {
  const first = name.trim().split(/\s+/)[0]
  const signedIn = !!SYNC_URL && !!db.cloud.currentUser.value?.isLoggedIn
  const tips = [
    t('Add anything from the top of the hub. Try “call the dentist fri 5pm” or “gym every weekday 6am”.'),
    !platform.installed() && t('Install {app} so it opens like an app: Settings → About → Install shows how.', { app: APP_NAME }),
    SYNC_URL && !signedIn && t('Using more than one device? Sign in under Settings → Sync & account to keep them the same.'),
    t('Change any of this later in Settings → You.'),
  ].filter((tip): tip is string => !!tip)
  return (
    <div className="pt-6">
      <div className="mb-6 flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/30">
        <Check size={30} strokeWidth={2.5} />
      </div>
      <Title>{first ? t('You’re all set, {name}.', { name: first }) : t('You’re all set.')}</Title>
      <ul className="space-y-3">
        {tips.map((tip) => (
          <li key={tip} className="flex gap-3 text-[15px] text-slate-600 dark:text-slate-300">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-500" />
            {tip}
          </li>
        ))}
      </ul>
    </div>
  )
}
