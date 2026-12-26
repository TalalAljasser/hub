import { useObservable } from 'dexie-react-hooks'
import { ChevronLeft, Languages } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, cx } from '../../components/ui'
import { APP_NAME, TERMS_VERSION } from '../../config'
import { SYNC_URL, db } from '../../db'
import { LANG, setLangSetting, t } from '../../i18n'
import { guessCurrency, readPref, setPref, type MoneyPrefs } from '../../lib/prefs'
import { NEW_PROFILE, type Profile } from '../../lib/profile'
import { platform } from '../../platform'
import { saveName } from '../profile/actions'
import { seedPatch } from '../profile/existing'
import { adoptExistingInstall } from '../profile/existingDb'
import { setHome, setHomeByName } from '../profile/location'
import type { ThemeProps } from '../profile/ThemePicker'
import { agreement, hasAgreed, healthChoice, healthPatch, moneyStepCurrency, stepsFor, waitingForAccount, type StepId } from './steps'
import { AccountStep, AgreeStep, DoneStep, LookStep, MoneyStep, NameStep, PlaceStep, SectionsStep, WelcomeStep, type Draft } from './StepViews'

/** What setup starts with: a saved (partly answered) profile over a new person's defaults. */
function draftFrom(saved: Partial<Profile> | undefined, currency: string): Draft {
  const p = { ...NEW_PROFILE, ...saved }
  return {
    name: p.name,
    place: p.city && typeof p.lat === 'number' && typeof p.lng === 'number' ? { name: p.city, country: p.country, lat: p.lat, lng: p.lng, timezone: p.timezone } : null,
    manual: p.city && typeof p.lat !== 'number' ? { city: p.city, country: p.country } : null,
    faith: p.faith !== 'none',
    student: p.student,
    health: healthChoice(p),
    music: p.music,
    currency,
    second: p.secondCurrency,
    agreed: hasAgreed(saved, TERMS_VERSION),
  }
}

/**
 * First-run setup: a few short steps, each saved as you go. Everything is optional except
 * agreeing to the terms at the end: Skip jumps there, and setup can't finish without it.
 */
export function Onboarding({ saved, ...theme }: ThemeProps & { saved?: Partial<Profile> }) {
  const steps = stepsFor(!!SYNC_URL)
  const user = useObservable(db.cloud.currentUser)
  const signedIn = !!SYNC_URL && !!user?.isLoggedIn
  const [step, setStep] = useState<StepId>('welcome')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [moneySaved, setMoneySaved] = useState<string>()
  const [draft, setDraft] = useState<Draft>(() => draftFrom(saved, guessCurrency()))
  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  // Whether the account's things have arrived since signing in here.
  const pulled = useRef(false)
  const index = steps.indexOf(step)

  // A money currency saved already (only read here; written at the money step).
  useEffect(() => {
    let live = true
    void readPref<Partial<MoneyPrefs>>('money').then((money) => {
      const cur = money?.currency
      if (!live || !cur) return
      setMoneySaved(cur)
      setDraft((d) => ({ ...d, currency: cur }))
    })
    return () => {
      live = false
    }
  }, [])

  /** The first save starts from a new person's defaults, not an old install's. */
  async function saveProfile(patch: Partial<Profile>) {
    const exists = !!(await readPref('profile'))
    const { onboarded: _o, ...base } = NEW_PROFILE
    await setPref<Profile>('profile', exists ? patch : { ...base, ...patch, onboarded: false })
  }

  /** Saves what this step asked. */
  async function commit(id: StepId) {
    switch (id) {
      case 'name':
        if (draft.name.trim() !== (saved?.name ?? '')) {
          await saveProfile({})
          await saveName(draft.name, saved?.name ?? '')
        }
        break
      case 'place':
        if (draft.place) {
          await saveProfile({})
          await setHome(draft.place)
        } else if (draft.manual) {
          await saveProfile({})
          await setHomeByName(draft.manual.city, draft.manual.country)
        }
        break
      case 'sections':
        await saveProfile({ faith: draft.faith ? 'islam' : 'none', student: draft.student, music: draft.music, ...healthPatch(draft.health) })
        break
      case 'money':
        await setPref<MoneyPrefs>('money', { currency: draft.currency })
        await saveProfile({ secondCurrency: draft.second })
        break
      case 'agree':
        if (!draft.agreed) throw new Error(t('Tick the box to agree before you carry on.'))
        await saveProfile(agreement(TERMS_VERSION, new Date()))
        break
    }
  }

  async function next() {
    platform.haptic()
    setBusy(true)
    setError('')
    try {
      await commit(step)
      const to = steps[index + 1]
      // Starting the money step: suggest the home country's currency.
      if (to === 'money') update({ currency: moneyStepCurrency(draft, moneySaved, guessCurrency()) })
      setStep(to)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t save that. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  async function finish() {
    setBusy(true)
    setError('')
    try {
      // Never finish without the agreement (it may have been skipped past somehow).
      if (!hasAgreed(await readPref<Partial<Profile>>('profile'), TERMS_VERSION)) {
        setStep('agree')
        setBusy(false)
        return
      }
      await saveProfile({ onboarded: true })
      platform.haptic('success')
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t save that. Try again.'))
      setBusy(false)
    }
  }

  /** Skip the questions: keep what's saved, fill the gaps with a new person's defaults, then the agreement. */
  async function skip() {
    platform.haptic()
    setBusy(true)
    setError('')
    try {
      const row = await readPref<Partial<Profile>>('profile')
      if (waitingForAccount({ hasProfile: !!row, signedIn, pulled: pulled.current, phase: db.cloud.syncState.value?.phase })) {
        throw new Error(t('Still getting your things. Try again in a moment.'))
      }
      const { onboarded: _o, ...base } = NEW_PROFILE
      await setPref<Profile>('profile', { ...seedPatch(row, base), onboarded: false })
      if (hasAgreed(row, TERMS_VERSION)) {
        await saveProfile({ onboarded: true })
        platform.haptic('success')
        return
      }
      setStep('agree')
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Couldn’t save that. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  /** Signed in on the account step: an account that's already set up skips the rest. */
  async function afterSignIn(): Promise<void> {
    // Skip, Back and Next wait: they'd save over, or walk past, what's on its way.
    setBusy(true)
    setError('')
    try {
      const pull = db.cloud.sync({ wait: true, purpose: 'pull' }).then(() => {
        pulled.current = true
      })
      await Promise.race([pull, new Promise((r) => setTimeout(r, 20_000))])
      const p = await readPref<Partial<Profile>>('profile')
      // Set up already: the gate sees the profile and closes setup.
      if (p?.onboarded) return
      if (await adoptExistingInstall()) return
      // Setup started on another device: carry on from its answers.
      if (p) setDraft((d) => ({ ...d, ...draftFrom(p, d.currency), agreed: d.agreed || hasAgreed(p, TERMS_VERSION) }))
      // The account's own currency counts as chosen.
      const currency = (await readPref<Partial<MoneyPrefs>>('money'))?.currency
      if (currency) {
        setMoneySaved(currency)
        update({ currency })
      }
      setStep(steps[steps.indexOf('account') + 1])
    } finally {
      setBusy(false)
    }
  }

  const middle = steps.slice(1, -1)
  const at = middle.indexOf(step)
  const canSkip = step !== 'agree' && step !== 'done'

  return (
    <div className="animate-fade fixed inset-0 z-[90] flex flex-col bg-slate-50 dark:bg-slate-950" role="dialog" aria-modal="true" aria-label={t('Set up {app}', { app: APP_NAME })}>
      <header className="pt-safe shrink-0">
        <div className="mx-auto flex h-14 w-full max-w-lg items-center justify-between gap-3 px-3">
          {index > 0 && step !== 'done' ? (
            <button
              type="button"
              onClick={() => {
                platform.haptic()
                setError('')
                setStep(steps[index - 1])
              }}
              disabled={busy}
              className="flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[17px] text-accent-600 disabled:opacity-40 dark:text-accent-400"
            >
              <ChevronLeft size={22} strokeWidth={2.25} className="rtl:-scale-x-100" /> {t('Back')}
            </button>
          ) : step === 'welcome' ? (
            // The other language, named in itself, for someone whose phone is set to one they don't read.
            <button
              type="button"
              lang={LANG === 'ar' ? 'en' : 'ar'}
              onClick={() => setLangSetting(LANG === 'ar' ? 'en' : 'ar')}
              className="flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[15px] text-accent-600 dark:text-accent-400"
            >
              <Languages size={17} aria-hidden /> {LANG === 'ar' ? 'English' : 'العربية'}
            </button>
          ) : (
            <span className="w-16" />
          )}
          {at >= 0 ? (
            <div className="flex gap-1.5" aria-label={t('Step {step} of {total}', { step: at + 1, total: middle.length })}>
              {middle.map((s, i) => (
                <span key={s} className={cx('h-1.5 rounded-full transition-all duration-300', i === at ? 'w-6 bg-accent-600' : i < at ? 'w-1.5 bg-accent-600/60' : 'w-1.5 bg-slate-300 dark:bg-slate-700')} />
              ))}
            </div>
          ) : (
            <span />
          )}
          {canSkip ? (
            <button type="button" onClick={() => void skip()} disabled={busy} className="w-16 rounded-lg px-1.5 py-1 text-end text-[15px] text-slate-500 hover:text-slate-800 disabled:opacity-40 dark:text-slate-400 dark:hover:text-slate-100">
              {t('Skip')}
            </button>
          ) : (
            <span className="w-16" />
          )}
        </div>
      </header>

      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div key={step} className="animate-panel mx-auto w-full max-w-lg px-5 pt-2 pb-6">
          {step === 'welcome' && <WelcomeStep />}
          {step === 'account' && <AccountStep afterSignIn={afterSignIn} />}
          {step === 'name' && <NameStep draft={draft} update={update} onEnter={() => void next()} />}
          {step === 'place' && <PlaceStep draft={draft} update={update} />}
          {step === 'sections' && <SectionsStep draft={draft} update={update} />}
          {step === 'money' && <MoneyStep draft={draft} update={update} />}
          {step === 'look' && <LookStep {...theme} />}
          {step === 'agree' && <AgreeStep draft={draft} update={update} />}
          {step === 'done' && <DoneStep name={draft.name} />}
          {error && <p className="mt-4 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        </div>
      </main>

      <footer className="pb-safe shrink-0 border-t border-slate-200/70 bg-slate-50/95 dark:border-slate-800/70 dark:bg-slate-950/95">
        <div className="mx-auto w-full max-w-lg px-5 py-3">
          {step === 'done' ? (
            <Button variant="primary" className="w-full py-3 text-base" disabled={busy} onClick={() => void finish()}>
              {t('Open {app}', { app: APP_NAME })}
            </Button>
          ) : (
            <Button variant="primary" className="w-full py-3 text-base" disabled={busy || (step === 'agree' && !draft.agreed)} onClick={() => void next()}>
              {nextLabel(step, draft, signedIn)}
            </Button>
          )}
        </div>
      </footer>
    </div>
  )
}

function nextLabel(step: StepId, d: Draft, signedIn: boolean): string {
  if (step === 'welcome') return t('Get started')
  if (step === 'account' && !signedIn) return t('Skip for now')
  if (step === 'name' && !d.name.trim()) return t('Skip for now')
  if (step === 'place' && !d.place && !d.manual) return t('Skip for now')
  if (step === 'agree') return t('Agree and continue')
  return t('Next')
}
