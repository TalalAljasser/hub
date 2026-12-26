import { Check, ChevronDown, Copy, Link2, RefreshCw, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, Card, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { t, tn } from '../../i18n'
import { tx } from '../../i18n/react'
import { formatClock, midSentence, relativeDay, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useOnline } from '../../lib/hooks'
import { PUSH_URL } from '../../lib/push'
import { currentLink } from '../connect/linkCopy'
import { serverErrorMessage } from '../profile/serverAccess'
import { createHealthLink, pullHealthDays, removeHealthLink, savedHealthLink, useAppleHealthPrefs } from './appleHealthApi'

/** Connecting Apple Health through an iPhone Shortcut: the secret link and step-by-step setup. */
export function AppleHealthCard({ startOpen }: { startOpen: boolean }) {
  const [prefs] = useAppleHealthPrefs()
  const online = useOnline()
  const [saved, setSaved] = useState(savedHealthLink)
  const link = currentLink(saved, prefs)
  const [open, setOpen] = useState(startOpen)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(serverErrorMessage(e, t('Something went wrong. Try again.')))
    } finally {
      setBusy(false)
    }
  }

  const make = () =>
    run(async () => {
      if (prefs.on && !confirm(t('Make a new link? The old one stops working, so you’ll need to paste the new one into your Shortcut.'))) return
      setSaved(await createHealthLink())
      setOpen(true)
      haptic('success')
    })

  const remove = () =>
    run(async () => {
      if (!confirm(t('Turn off the Apple Health link? Your Shortcut stops working. Days already in {app} are kept.', { app: APP_NAME }))) return
      await removeHealthLink()
      setSaved({ url: '' })
      haptic('warning')
    })

  const pull = () =>
    run(async () => {
      const n = await pullHealthDays()
      toast(n ? tn(n, 'Got {n} day from Apple Health.', 'Got {n} days from Apple Health.') : t('Nothing new from Apple Health yet.'))
    })

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      haptic('success')
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError(t('Couldn’t copy. Press and hold the link to copy it instead.'))
    }
  }

  if (!PUSH_URL) {
    return (
      <Card title="Apple Health" icon={<Smartphone size={16} className="text-rose-500" />}>
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('Apple Health comes in through the {app} server, and this copy of {app} isn’t connected to one.', { app: APP_NAME })}</p>
      </Card>
    )
  }

  return (
    <Card
      title="Apple Health"
      icon={<Smartphone size={16} className="text-rose-500" />}
      action={
        prefs.on && (
          <Button size="sm" variant="ghost" onClick={() => void pull()} disabled={busy || !online}>
            <RefreshCw size={14} className={cx(busy && 'animate-spin')} /> {t('Check now')}
          </Button>
        )
      }
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {prefs.on
          ? prefs.lastAt
            ? t('Last update {day} at {time}.', { day: midSentence(relativeDay(todayKey(new Date(prefs.lastAt)))), time: formatClock(new Date(prefs.lastAt)) })
            : t('Linked. Numbers show here after your Shortcut runs.')
          : t('Bring in steps, active energy, weight, resting heart rate and sleep with a Shortcut on your iPhone that runs every evening.')}
      </p>
      {!online && <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{t('You’re offline.')}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {!prefs.on ? (
          <Button variant="primary" onClick={() => void make()} disabled={busy || !online}>
            <Link2 size={15} /> {busy ? t('Making a link…') : t('Get my link')}
          </Button>
        ) : (
          <>
            <Button size="sm" onClick={() => void make()} disabled={busy || !online}>
              {t('New link')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void remove()} disabled={busy || !online}>
              {t('Turn off')}
            </Button>
          </>
        )}
      </div>

      {link && (
        <div className="mt-3">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{t('Your link (keep it private, like a password)')}</p>
          <div className="mt-1 flex gap-2">
            <input className="field py-1.5 font-mono text-xs" readOnly value={link} onFocus={(e) => e.target.select()} aria-label={t('Your Apple Health link')} />
            <Button size="sm" onClick={() => void copy()}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? t('Copied') : t('Copy')}
            </Button>
          </div>
        </div>
      )}
      {prefs.on && !link && (
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">{t('The link was made on another device. Make a new one here if you need to see it.')}</p>
      )}
      {error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      {prefs.on && (
        <>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="mt-3 flex items-center gap-1 text-sm font-medium text-accent-600 dark:text-accent-400"
            aria-expanded={open}
          >
            <ChevronDown size={15} className={cx('transition', open && 'rotate-180')} /> {t('How to set up the Shortcut')}
          </button>
          {open && <ShortcutSteps />}
        </>
      )}
    </Card>
  )
}

/** The steps in the Shortcuts app; the names in bold are its own buttons and actions. */
function ShortcutSteps() {
  const b = (text: string) => <b>{text}</b>
  const i = (text: string) => <i>{text}</i>
  const code = (text: string) => <code>{text}</code>
  return (
    <ol className="mt-2 list-decimal space-y-2 ps-5 text-sm text-slate-600 dark:text-slate-300">
      <li>
        {tx('On your iPhone, open {shortcuts} → {automation} → {plus} → {timeOfDay}. Pick a time late in the evening (say 10 pm), {daily}, and {runNow}. Tap {next}, then {blank}.', {
          shortcuts: b(t('Shortcuts')),
          automation: b(t('Automation')),
          plus: b('+'),
          timeOfDay: b(t('Time of Day')),
          daily: b(t('Daily')),
          runNow: b(t('Run Immediately')),
          next: b(t('Next')),
          blank: b(t('New Blank Automation')),
        })}
      </li>
      <li>
        {tx('Add {find}: {type} and {start}. Then add {stats} and set it to {sum}.', {
          find: b(t('Find Health Samples')),
          type: i(t('Type is Steps')),
          start: i(t('Start Date is Today')),
          stats: b(t('Calculate Statistics')),
          sum: b(t('Sum')),
        })}
      </li>
      <li>
        {tx(
          'Optional, the same way: {active} ({sum}); {weight} and {heartRate} (sort by {startDate}, latest first, {limit}).',
          {
            active: i(t('Active Energy')),
            weight: i(t('Weight')),
            heartRate: i(t('Resting Heart Rate')),
            startDate: i(t('Start Date')),
            limit: i(t('Limit 1')),
          },
          { sum: t('Sum') },
        )}
      </li>
      <li>
        {tx(
          'Add {getContents}. Paste your link, tap {showMore}, set {method} to {post} and {body} to {json}. Add a {number} field {steps} set to the Statistics result, and if you added them, {activeKcal}, {weightKg} and {restingHr}. ({sleepHours} works too.)',
          {
            getContents: b(t('Get Contents of URL')),
            showMore: b(t('Show More')),
            method: b(t('Method')),
            post: b('POST'),
            body: b(t('Request Body')),
            json: b('JSON'),
            number: b(t('Number')),
            steps: code('steps'),
            activeKcal: code('activeKcal'),
            weightKg: code('weightKg'),
            restingHr: code('restingHr'),
            sleepHours: code('sleepHours'),
          },
        )}
      </li>
      <li>{t('Tap the play button to test it. It should say “Saved in {app}”. {app} picks up new numbers when you open Health.', { app: APP_NAME })}</li>
    </ol>
  )
}
