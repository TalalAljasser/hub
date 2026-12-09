import { Sparkles } from 'lucide-react'
import { Card, Toggle } from '../../components/ui'
import type { ReactNode } from 'react'
import { t } from '../../i18n'
import { useServerStatus } from '../profile/providers'
import { aiStateText, useAiPrefs, useAiState } from './status'

/** Settings: is Claude available, today's allowance, and which automatic AI extras are on. */
export function AiCard() {
  const state = useAiState()
  const [prefs, setPrefs] = useAiPrefs()
  const status = useServerStatus(true)
  const allowance = status?.allowance
  return (
    <Card title={t('AI (Claude)')} icon={<Sparkles size={16} className="text-violet-500" />}>
      <p className="text-sm text-slate-600 dark:text-slate-300">
        {state === 'checking' ? t('Checking…') : state === 'ready' ? t('Claude is ready. Ask Hub, Brain dump, Snap, Plan my day and the weekly review all work.') : aiStateText(state)}
      </p>
      {state === 'ready' && allowance && allowance.limit !== null && (
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('Today: {used} of {limit} AI requests used. It starts again tomorrow.', { used: Math.min(allowance.used, allowance.limit), limit: allowance.limit })}</p>
      )}
      <div className="mt-3 space-y-3">
        <Row title={t('Morning brief')} hint={t('A few lines about your day on the hub each morning, written once a day.')}>
          <Toggle label={t('Morning brief')} checked={prefs.brief} onChange={(brief) => void setPrefs({ brief })} />
        </Row>
        {prefs.brief && (
          <Row title={t('Send it as a notification')} hint={t('Written and sent at this time each morning to your devices with reminders on. It counts towards your daily AI allowance.')}>
            <div className="flex items-center gap-2">
              {prefs.briefPush && (
                <input
                  type="time"
                  className="field w-28"
                  aria-label={t('Brief time')}
                  value={prefs.briefTime ?? '07:30'}
                  onChange={(e) => e.target.value && void setPrefs({ briefTime: e.target.value })}
                />
              )}
              <Toggle label={t('Send it as a notification')} checked={!!prefs.briefPush} onChange={(briefPush) => void setPrefs({ briefPush })} />
            </div>
          </Row>
        )}
        <Row
          title={t('Sort my inbox')}
          hint={t('Sorts new emails into Needs reply, FYI and Newsletters from the sender, subject and preview, and sums up a long email (or finds its deadline) when you open it, which sends its text.')}
        >
          <Toggle label={t('Sort my inbox')} checked={prefs.mail} onChange={(mail) => void setPrefs({ mail })} />
        </Row>
      </div>
      <p className="mt-3 text-xs text-slate-400">
        {t('Only what each feature needs is sent to Claude, through the Hub server. Shop names from imported payments are sent too, so they’re filed under a category. Nothing else is added or changed until you say so.')}
      </p>
    </Card>
  )
}

function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  )
}
