import { Loader2, Mail, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card } from '../../components/ui'
import { APP_NAME } from '../../config'
import { t } from '../../i18n'
import { useOnline } from '../../lib/hooks'
import { DEFAULT_MAIL, PROVIDERS, PROVIDER_NAME, connectMail, disconnectMail, useMailStatus, type MailPrefs, type Provider } from '../../lib/mail'
import { usePref } from '../../lib/prefs'
import { fetchGoogleStatus } from '../calendar/gcal'
import { noteServerError, serverErrorMessage } from '../profile/serverAccess'

/** What disconnecting says first: Gmail's sign-in also carries Google Calendar access. */
function disconnectWords(p: Provider): string {
  if (p === 'google') return t('Disconnect Gmail? {app} stops showing and sending its email, and Google Calendar access is removed too.', { app: APP_NAME })
  return t('Disconnect {name}? {app} stops showing and sending its email.', { name: PROVIDER_NAME[p], app: APP_NAME })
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
    <Card title={t('Email')} icon={<Mail size={16} className="text-cyan-600" />}>
      <ul className="-mt-1 divide-y divide-slate-100 dark:divide-slate-800">
        {PROVIDERS.map((p) => {
          const a = status[p]
          return (
            <li key={p} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{PROVIDER_NAME[p]}</p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {a.connected
                    ? a.email || t('Connected')
                    : a.configured
                      ? t('Not connected')
                      : p === 'microsoft'
                        ? t('Write and polish in {app}, then it opens in Outlook to send', { app: APP_NAME })
                        : t('Not set up on the {app} server yet', { app: APP_NAME })}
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
                    {busy === p && <Loader2 size={14} className="animate-spin" />} {t('Disconnect')}
                  </Button>
                ) : (
                  <Button size="sm" variant="primary" disabled={!!busy || !online} onClick={() => void run(p, () => connectMail(p))}>
                    {busy === p && <Loader2 size={14} className="animate-spin" />} {t('Connect')}
                  </Button>
                ))}
            </li>
          )
        })}
      </ul>
      <label className="mt-3 block">
        <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Sign emails as')}</span>
        <input
          className="field w-full"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() !== prefs.signName && void setPrefs({ signName: name.trim() })}
          placeholder={t('Your first name')}
        />
      </label>
      <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
        <Sparkles size={13} className="text-violet-500" />
        {status.ai ? t('AI writing is on (Claude).') : t('AI writing turns on once a Claude API key is added to the {app} server.', { app: APP_NAME })}
      </p>
      {(err || error) && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{err || error}</p>}
    </Card>
  )
}
