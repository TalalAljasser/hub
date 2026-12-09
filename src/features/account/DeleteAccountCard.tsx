import { useObservable } from 'dexie-react-hooks'
import { Loader2, Trash2, UserX } from 'lucide-react'
import { useState } from 'react'
import { Button, Card } from '../../components/ui'
import { SYNC_URL, db } from '../../db'
import { t } from '../../i18n'
import { useOnline } from '../../lib/hooks'
import { deleteAccount } from './deleteAccount'

/**
 * Settings → Sync & account: delete the Hub account and everything in it, everywhere.
 * Asks twice (a warning in the card, then a last check), then deletes the server's copy and
 * the sync account, and wipes this device.
 */
export function DeleteAccountCard() {
  const user = useObservable(db.cloud.currentUser)
  const online = useOnline()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!SYNC_URL || !user?.isLoggedIn) return null

  async function run() {
    if (!confirm(t('Last check: delete your Hub account and everything in it, on every device? This can’t be undone.'))) return
    setBusy(true)
    setError('')
    try {
      await deleteAccount()
      location.replace(location.pathname)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Something went wrong. Try again.'))
      setBusy(false)
    }
  }

  return (
    <Card title={t('Delete account')} icon={<UserX size={16} className="text-rose-500" />}>
      <div className="space-y-3 text-sm">
        <p className="text-slate-600 dark:text-slate-300">
          {t('Deletes your Hub account ({email}) and everything in it: your data on every device, reminders, and your email, calendar, Whoop and bank connections.', { email: user.email || user.userId || '' })}
        </p>
        {!asking ? (
          <Button variant="danger" onClick={() => setAsking(true)}>
            <Trash2 size={16} /> {t('Delete account…')}
          </Button>
        ) : (
          <div className="space-y-3 rounded-xl bg-rose-50 p-3 dark:bg-rose-500/10">
            <p className="font-medium text-rose-800 dark:text-rose-200">{t('This can’t be undone.')}</p>
            <p className="text-rose-800 dark:text-rose-200">{t('If you want a copy, use Export backup under Privacy & data first. Email, Whoop and your bank keep their own copies; only Hub’s access to them ends.')}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="danger" className="font-semibold" disabled={busy || !online} onClick={() => void run()}>
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} {busy ? t('Deleting…') : t('Delete everything')}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setAsking(false)}>
                {t('Cancel')}
              </Button>
            </div>
            {!online && <p className="text-xs text-rose-700 dark:text-rose-300">{t('You’re offline. Deleting your account needs the internet.')}</p>}
          </div>
        )}
        {error && (
          <p className="text-rose-600 dark:text-rose-400" role="alert">
            {error}
          </p>
        )}
      </div>
    </Card>
  )
}
