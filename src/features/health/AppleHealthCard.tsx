import { Check, ChevronDown, Copy, Link2, RefreshCw, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, Card, cx } from '../../components/ui'
import { formatClock, relativeDay, todayKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import { useOnline } from '../../lib/hooks'
import { PUSH_URL } from '../../lib/push'
import { createHealthLink, pullHealthDays, removeHealthLink, savedHealthLink, useAppleHealthPrefs } from './appleHealthApi'

/** Connecting Apple Health through an iPhone Shortcut: the secret link and step-by-step setup. */
export function AppleHealthCard({ startOpen }: { startOpen: boolean }) {
  const [prefs] = useAppleHealthPrefs()
  const online = useOnline()
  const [link, setLink] = useState(savedHealthLink)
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
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const make = () =>
    run(async () => {
      if (prefs.on && !confirm('Make a new link? The old one stops working, so you’ll need to paste the new one into your Shortcut.')) return
      setLink(await createHealthLink())
      setOpen(true)
      haptic('success')
    })

  const remove = () =>
    run(async () => {
      if (!confirm('Turn off the Apple Health link? Your Shortcut stops working. Days already in Hub are kept.')) return
      await removeHealthLink()
      setLink('')
      haptic('warning')
    })

  const pull = () =>
    run(async () => {
      const n = await pullHealthDays()
      toast(n ? `Got ${n} day${n === 1 ? '' : 's'} from Apple Health.` : 'Nothing new from Apple Health yet.')
    })

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      haptic('success')
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Couldn’t copy. Press and hold the link to copy it instead.')
    }
  }

  if (!PUSH_URL) {
    return (
      <Card title="Apple Health" icon={<Smartphone size={16} className="text-rose-500" />}>
        <p className="text-sm text-slate-500 dark:text-slate-400">Apple Health comes in through the Hub server, and this copy of Hub isn’t connected to one.</p>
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
            <RefreshCw size={14} className={cx(busy && 'animate-spin')} /> Check now
          </Button>
        )
      }
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {prefs.on
          ? prefs.lastAt
            ? `Last update ${relativeDay(todayKey(new Date(prefs.lastAt))).toLowerCase()} at ${formatClock(new Date(prefs.lastAt))}.`
            : 'Linked. Numbers show here after your Shortcut runs.'
          : 'Bring in steps, active energy, weight, resting heart rate and sleep with a Shortcut on your iPhone that runs every evening.'}
      </p>
      {!online && <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">You’re offline.</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {!prefs.on ? (
          <Button variant="primary" onClick={() => void make()} disabled={busy || !online}>
            <Link2 size={15} /> {busy ? 'Making a link…' : 'Get my link'}
          </Button>
        ) : (
          <>
            <Button size="sm" onClick={() => void make()} disabled={busy || !online}>
              New link
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void remove()} disabled={busy || !online}>
              Turn off
            </Button>
          </>
        )}
      </div>

      {link && (
        <div className="mt-3">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Your link (keep it private, like a password)</p>
          <div className="mt-1 flex gap-2">
            <input className="field py-1.5 font-mono text-xs" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Your Apple Health link" />
            <Button size="sm" onClick={() => void copy()}>
              {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </div>
      )}
      {prefs.on && !link && (
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">The link was made on another device. Make a new one here if you need to see it.</p>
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
            <ChevronDown size={15} className={cx('transition', open && 'rotate-180')} /> How to set up the Shortcut
          </button>
          {open && <ShortcutSteps />}
        </>
      )}
    </Card>
  )
}

function ShortcutSteps() {
  return (
    <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-slate-600 dark:text-slate-300">
      <li>
        On your iPhone, open <b>Shortcuts</b> → <b>Automation</b> → <b>+</b> → <b>Time of Day</b>. Pick a time late in the evening (say 10 pm), <b>Daily</b>,
        and <b>Run Immediately</b>. Tap <b>Next</b>, then <b>New Blank Automation</b>.
      </li>
      <li>
        Add <b>Find Health Samples</b>: <i>Type is Steps</i> and <i>Start Date is Today</i>. Then add <b>Calculate Statistics</b> and set it to <b>Sum</b>.
      </li>
      <li>
        Optional, the same way: <i>Active Energy</i> (Sum); <i>Weight</i> and <i>Resting Heart Rate</i> (sort by <i>Start Date</i>, latest first, <i>Limit 1</i>).
      </li>
      <li>
        Add <b>Get Contents of URL</b>. Paste your link, tap <b>Show More</b>, set <b>Method</b> to <b>POST</b> and <b>Request Body</b> to <b>JSON</b>. Add a
        <b> Number</b> field <code>steps</code> set to the Statistics result, and if you added them, <code>activeKcal</code>, <code>weightKg</code> and{' '}
        <code>restingHr</code>. (<code>sleepHours</code> works too.)
      </li>
      <li>
        Tap the play button to test it. It should say “Saved in Hub”. Hub picks up new numbers when you open Health.
      </li>
    </ol>
  )
}
