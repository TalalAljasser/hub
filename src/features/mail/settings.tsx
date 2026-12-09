import { Loader2, Mail, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card } from '../../components/ui'
import { useOnline } from '../../lib/hooks'
import { DEFAULT_MAIL, PROVIDERS, PROVIDER_NAME, connectMail, disconnectMail, useMailStatus, type MailPrefs, type Provider } from '../../lib/mail'
import { usePref } from '../../lib/prefs'
import { fetchGoogleStatus } from '../calendar/gcal'
import { noteServerError, serverErrorMessage } from '../profile/serverAccess'

/** What disconnecting says first: Gmail's sign-in also carries Google Calendar access. */
function disconnectWords(p: Provider): string {
  if (p === 'google') return 'Disconnect Gmail? Hub stops showing and sending its email, and Google Calendar access is removed too.'
  return `Disconnect ${PROVIDER_NAME[p]}? Hub stops showing and sending its email.`
}

async function disconnect(p: Provider): Promise<void> {
  await disconnectMail(p)
  // Calendar access went with it: the Calendar settings should say so straight away.
  if (p === 'google') await fetchGoogleStatus().catch(() => {})
}

/** Settings: connect Gmail / Outlook, the name emails are signed with, AI status. */
export function EmailCard() {
  const { status, refresh, error } = useMailStatus()
  const [prefs, setPrefs] = usePref<MailPrefs>('mail', DEFAULT_MAIL)
  const [name, setName] = useState(prefs.signName)
  const [busy, setBusy] = useState<Provider | null>(null)
  const [err, setErr] = useState('')
  const online = useOnline()

  useEffect(() => setName(prefs.signName), [prefs.signName])
  useEffect(() => {
    void refresh()
  }, [refresh])

  async function run(p: Provider, fn: () => Promise<void>) {
    setBusy(p)
    setErr('')
    try {
      await fn()
    } catch (e) {
      noteServerError(e)
      setErr(serverErrorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card title="Email" icon={<Mail size={16} className="text-cyan-600" />}>
      <ul className="-mt-1 divide-y divide-slate-100 dark:divide-slate-800">
        {PROVIDERS.map((p) => {
          const a = status[p]
          return (
            <li key={p} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{PROVIDER_NAME[p]}</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {a.connected
                    ? a.email || 'Connected'
                    : a.configured
                      ? 'Not connected'
                      : p === 'microsoft'
                        ? 'Write and polish in Hub, then it opens in Outlook to send'
                        : 'Not set up on the Hub server yet'}
                </p>
              </div>
              {a.configured &&
                (a.connected ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!!busy || !online}
                    onClick={() => confirm(disconnectWords(p)) && void run(p, () => disconnect(p))}
                  >
                    {busy === p && <Loader2 size={14} className="animate-spin" />} Disconnect
                  </Button>
                ) : (
                  <Button size="sm" variant="primary" disabled={!!busy || !online} onClick={() => void run(p, () => connectMail(p))}>
                    {busy === p && <Loader2 size={14} className="animate-spin" />} Connect
                  </Button>
                ))}
            </li>
          )
        })}
      </ul>
      <label className="mt-3 block">
        <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Sign emails as</span>
        <input
          className="field w-full"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() !== prefs.signName && void setPrefs({ signName: name.trim() })}
          placeholder="Your first name"
        />
      </label>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <Sparkles size={13} className="text-violet-500" />
        {status.ai ? 'AI writing is on (Claude).' : 'AI writing turns on once a Claude API key is added to the Hub server.'}
      </p>
      {(err || error) && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{err || error}</p>}
    </Card>
  )
}
