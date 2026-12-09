import { CalendarDays, Loader2, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { toast } from '../../components/Toast'
import { Button, Card, IconButton, Toggle, cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { t } from '../../i18n'
import { removeFeed } from '../../lib/connect'
import { formatClock, toKey } from '../../lib/dates'
import { DEFAULT_FEEDS, type FeedPrefs } from '../../lib/feeds'
import { useOnline } from '../../lib/hooks'
import { setPref, usePref } from '../../lib/prefs'
import { DOT } from '../../lib/colors'
import {
  allowCalendarAccess,
  errorText,
  hideGoogle,
  refreshCalendars,
  setCalendarShown,
  syncGoogle,
  turnOffGoogle,
  turnOnGoogle,
  useGooglePrefs,
  useGoogleStatus,
  type GooglePrefs,
} from './gcal'
import { useProviderAvailable } from '../profile/providers'
import { duplicateFeeds } from './gcalMap'
import { shortDay } from './time'

/** Settings: allow calendar access, pick which Google calendars show, where new events go. */
export function GoogleCalendarCard() {
  const { status, refresh, error } = useGoogleStatus()
  const open = useProviderAvailable('gcal')
  const [prefs] = useGooglePrefs()
  const [feeds] = usePref<FeedPrefs>('feeds', DEFAULT_FEEDS)
  const online = useOnline()
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState('')

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key)
    setErr('')
    try {
      await fn()
    } catch (e) {
      setErr(errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const checked = status.updatedAt > 0
  const access = status.access
  const dups = prefs.on ? duplicateFeeds(feeds.list, prefs.calendars) : []
  const writable = prefs.calendars.filter((c) => c.on && c.canEdit)

  const app = { app: APP_NAME }
  let line: string
  if (!checked) line = error || (online ? t('Checking…') : t('You’re offline.'))
  else if (!open && access === 'none') line = t('Google Calendar is coming soon.')
  else if (!status.configured) line = t('Not set up on the {app} server yet', app)
  else if (access === 'none') line = status.gmail ? t('Gmail is connected ({email}). Allow calendar access to see your events here too.', { email: status.email }) : t('See and change your Google Calendar events in {app}.', app)
  else line = access === 'read' ? t('{account} · view only', { account: status.email || t('Connected') }) : status.email || t('Connected')

  async function stop() {
    const ask = status.gmail
      ? t('Stop using Google Calendar? Its events leave {app} (they stay in Google). Gmail stays connected.', app)
      : t('Stop using Google Calendar? Its events leave {app} (they stay in Google) and {app}’s access to your Google account is removed.', app)
    if (!confirm(ask)) return
    await run('off', async () => {
      await turnOffGoogle()
      toast(t('Google Calendar is off'))
    })
  }

  return (
    <Card title={t('Google Calendar')} icon={<CalendarDays size={16} className="text-blue-500" />}>
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <p className={cx('min-w-0 flex-1 text-sm', !checked && error ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>{line}</p>
          {checked && status.configured && open && access === 'none' && (
            <Button size="sm" variant="primary" disabled={!!busy || !online} onClick={() => void run('allow', allowCalendarAccess)}>
              {busy === 'allow' && <Loader2 size={14} className="animate-spin" />} {t('Allow calendar access')}
            </Button>
          )}
          {!checked && error && online && (
            <Button size="sm" variant="ghost" onClick={() => void refresh()}>
              {t('Try again')}
            </Button>
          )}
        </div>

        {access !== 'none' && (
          <>
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium">{t('Show in {app}', app)}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('Events from the calendars you pick, a month back to six months ahead.')}</p>
              </div>
              <Toggle
                label={t('Show Google Calendar in {app}', app)}
                checked={prefs.on}
                onChange={(v) => void run('show', () => (v ? turnOnGoogle() : hideGoogle()))}
              />
            </div>

            {access === 'read' && (
              <div className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
                <p className="min-w-0 flex-1 text-xs text-slate-600 dark:text-slate-300">{t('{app} can show your events but not change them.', app)}</p>
                <Button size="sm" variant="ghost" disabled={!!busy || !online} onClick={() => void run('allow', allowCalendarAccess)}>
                  {t('Allow editing')}
                </Button>
              </div>
            )}

            {prefs.on && (
              <>
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">{t('Calendars')}</p>
                    <IconButton label={t('Update calendars now')} disabled={!!busy || !online} onClick={() => void run('sync', () => refreshCalendars().then(() => syncGoogle()))}>
                      <RefreshCw size={16} className={cx(busy === 'sync' && 'animate-spin')} />
                    </IconButton>
                  </div>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {prefs.calendars.map((c) => (
                      <li key={c.id} className="flex items-center gap-3 py-2">
                        <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', DOT[c.color])} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm">{c.name}</p>
                          {!c.canEdit && <p className="text-xs text-slate-500 dark:text-slate-400">{t('View only')}</p>}
                        </div>
                        <Toggle label={t('Show {name}', { name: c.name })} checked={c.on} onChange={(v) => void run(c.id, () => setCalendarShown(c.id, v))} />
                      </li>
                    ))}
                  </ul>
                  {prefs.calendars.length === 0 && <p className="py-2 text-sm text-slate-400">{t('No calendars yet. Tap update to look again.')}</p>}
                  <p className={cx('mt-1 text-xs', prefs.lastError ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400')}>
                    {prefs.lastError ? prefs.lastError : prefs.lastSync ? lastSynced(prefs.lastSync) : t('Not synced yet')}
                  </p>
                </div>

                {access === 'full' && writable.length > 0 && (
                  <label className="flex items-center justify-between gap-4">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{t('New events go to')}</span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">{t('You can still pick when you add one.')}</span>
                    </span>
                    <select
                      className="field w-auto max-w-[11rem]"
                      value={writable.some((c) => c.id === prefs.saveTo) ? prefs.saveTo : ''}
                      onChange={(e) => void setPref<GooglePrefs>('gcal', { saveTo: e.target.value })}
                    >
                      <option value="">{APP_NAME}</option>
                      {writable.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {dups.map((f) => (
                  <div key={f.id} className="flex items-center gap-3 rounded-lg bg-amber-50 px-3 py-2 dark:bg-amber-500/10">
                    <p className="min-w-0 flex-1 text-xs text-amber-900 dark:text-amber-100">
                      {t('Your calendar link “{name}” is the same calendar, so {app} hides its events. You can remove the link.', { name: f.name, ...app })}
                    </p>
                    <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void run(f.id, () => removeFeed(f.id))}>
                      {t('Remove link')}
                    </Button>
                  </div>
                ))}
              </>
            )}

            <div className="flex justify-end">
              <Button size="sm" variant="ghost" disabled={!!busy || !online} onClick={() => void stop()}>
                {busy === 'off' && <Loader2 size={14} className="animate-spin" />} {t('Stop using Google Calendar')}
              </Button>
            </div>
          </>
        )}

        {err && <p className="text-sm text-rose-600 dark:text-rose-400">{err}</p>}
        {!online && access !== 'none' && <p className="text-xs text-slate-500 dark:text-slate-400">{t('You’re offline. Changes to Google Calendar wait until you’re back online.')}</p>}
      </div>
    </Card>
  )
}

/** "Updated at 09:30", "Updated Mon 8 Dec at 09:30" */
function lastSynced(ms: number): string {
  const d = new Date(ms)
  const key = toKey(d)
  return key === toKey(new Date()) ? t('Updated at {time}', { time: formatClock(d) }) : t('Updated {day} at {time}', { day: shortDay(key), time: formatClock(d) })
}
