import { ChevronLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, cx } from '../../components/ui'
import { SYNC_URL, db } from '../../db'
import { guessCurrency, setPref, type MoneyPrefs } from '../../lib/prefs'
import { NEW_PROFILE, type Profile } from '../../lib/profile'
import { platform } from '../../platform'
import { saveName } from '../profile/actions'
import { seedPatch } from '../profile/existing'
import { adoptExistingInstall } from '../profile/existingDb'
import { setHome, setHomeByName } from '../profile/location'
import type { ThemeProps } from '../profile/ThemePicker'
import { STEPS, healthChoice, healthPatch, suggestedCurrency, type StepId } from './steps'
import { DoneStep, LookStep, MoneyStep, NameStep, PlaceStep, SectionsStep, WelcomeStep, type Draft } from './StepViews'

/** First-run setup: a few short steps, each saved as you go; skippable at any point. */
export function Onboarding({ saved, ...theme }: ThemeProps & { saved?: Partial<Profile> }) {
  const start = { ...NEW_PROFILE, ...saved }
  const [step, setStep] = useState<StepId>('welcome')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [moneySaved, setMoneySaved] = useState<string>()
  const [draft, setDraft] = useState<Draft>(() => ({
    name: start.name,
    place: start.city && typeof start.lat === 'number' && typeof start.lng === 'number' ? { name: start.city, country: start.country, lat: start.lat, lng: start.lng, timezone: start.timezone } : null,
    manual: start.city && typeof start.lat !== 'number' ? { city: start.city, country: start.country } : null,
    faith: start.faith !== 'none',
    student: start.student,
    health: healthChoice(start),
    music: start.music,
    currency: guessCurrency(),
    second: start.secondCurrency,
  }))
  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))
  const index = STEPS.indexOf(step)

  // A money currency saved already (only read here; written at the money step).
  useEffect(() => {
    let live = true
    void db.prefs.get('money').then((row) => {
      const cur = (row?.value as Partial<MoneyPrefs> | undefined)?.currency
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
    const exists = !!(await db.prefs.get('profile'))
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
    }
  }

  async function next() {
    platform.haptic()
    setBusy(true)
    setError('')
    try {
      await commit(step)
      const to = STEPS[index + 1]
      // Starting the money step: suggest the home country's currency.
      if (to === 'money') update({ currency: suggestedCurrency(draft.place?.country ?? draft.manual?.country ?? '', moneySaved, guessCurrency()) })
      setStep(to)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save that. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function finish() {
    setBusy(true)
    try {
      await saveProfile({ onboarded: true })
      platform.haptic('success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save that. Try again.')
      setBusy(false)
    }
  }

  /** Skip the rest: keep what's saved, fill the gaps with a new person's defaults. */
  async function skip() {
    platform.haptic()
    setBusy(true)
    try {
      const row = (await db.prefs.get('profile'))?.value as Partial<Profile> | undefined
      const { onboarded: _o, ...base } = NEW_PROFILE
      await setPref<Profile>('profile', seedPatch(row, base))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t save that. Try again.')
      setBusy(false)
    }
  }

  /** Signed in on the welcome step: an account that's already set up skips the rest. */
  async function afterSignIn(): Promise<void> {
    await Promise.race([db.cloud.sync({ wait: true, purpose: 'pull' }), new Promise((r) => setTimeout(r, 20_000))])
    const p = (await db.prefs.get('profile'))?.value as Partial<Profile> | undefined
    if (p?.onboarded) return
    if (await adoptExistingInstall()) return
    setStep('name')
  }

  const middle = STEPS.slice(1, -1)
  const at = middle.indexOf(step)

  return (
    <div className="animate-fade fixed inset-0 z-[90] flex flex-col bg-slate-50 dark:bg-slate-950" role="dialog" aria-modal="true" aria-label="Set up Hub">
      <header className="pt-safe shrink-0">
        <div className="mx-auto flex h-14 w-full max-w-lg items-center justify-between gap-3 px-3">
          {index > 0 && step !== 'done' ? (
            <button
              type="button"
              onClick={() => {
                platform.haptic()
                setStep(STEPS[index - 1])
              }}
              className="flex items-center gap-0.5 rounded-lg px-1.5 py-1 text-[17px] text-accent-600 dark:text-accent-400"
            >
              <ChevronLeft size={22} strokeWidth={2.25} /> Back
            </button>
          ) : (
            <span className="w-16" />
          )}
          {at >= 0 ? (
            <div className="flex gap-1.5" aria-label={`Step ${at + 1} of ${middle.length}`}>
              {middle.map((s, i) => (
                <span key={s} className={cx('h-1.5 rounded-full transition-all duration-300', i === at ? 'w-6 bg-accent-600' : i < at ? 'w-1.5 bg-accent-600/60' : 'w-1.5 bg-slate-300 dark:bg-slate-700')} />
              ))}
            </div>
          ) : (
            <span />
          )}
          {step !== 'done' ? (
            <button type="button" onClick={() => void skip()} disabled={busy} className="w-16 rounded-lg px-1.5 py-1 text-right text-[15px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100">
              Skip
            </button>
          ) : (
            <span className="w-16" />
          )}
        </div>
      </header>

      <main className="flex-1 overflow-y-auto overscroll-contain">
        <div key={step} className="animate-panel mx-auto w-full max-w-lg px-5 pt-2 pb-6">
          {step === 'welcome' && <WelcomeStep canSignIn={!!SYNC_URL} afterSignIn={afterSignIn} />}
          {step === 'name' && <NameStep draft={draft} update={update} onEnter={() => void next()} />}
          {step === 'place' && <PlaceStep draft={draft} update={update} />}
          {step === 'sections' && <SectionsStep draft={draft} update={update} />}
          {step === 'money' && <MoneyStep draft={draft} update={update} />}
          {step === 'look' && <LookStep {...theme} />}
          {step === 'done' && <DoneStep name={draft.name} />}
          {error && <p className="mt-4 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        </div>
      </main>

      <footer className="pb-safe shrink-0 border-t border-slate-200/70 bg-slate-50/95 dark:border-slate-800/70 dark:bg-slate-950/95">
        <div className="mx-auto w-full max-w-lg px-5 py-3">
          {step === 'done' ? (
            <Button variant="primary" className="w-full py-3 text-base" disabled={busy} onClick={() => void finish()}>
              Open Hub
            </Button>
          ) : (
            <Button variant="primary" className="w-full py-3 text-base" disabled={busy} onClick={() => void next()}>
              {step === 'welcome' ? 'Get started' : nextLabel(step, draft)}
            </Button>
          )}
        </div>
      </footer>
    </div>
  )
}

function nextLabel(step: StepId, d: Draft): string {
  if (step === 'name' && !d.name.trim()) return 'Skip for now'
  if (step === 'place' && !d.place && !d.manual) return 'Skip for now'
  return 'Next'
}
