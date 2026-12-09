import { Moon } from 'lucide-react'
import { Card, Field } from '../../components/ui'
import { t } from '../../i18n'
import { tx } from '../../i18n/react'
import type { Go } from '../../lib/hooks'
import { usePref } from '../../lib/prefs'
import { useProfile } from '../../lib/profile'
import { DEFAULT_FAITH_REMINDERS, FAITH_REMINDERS_KEY, type FaithReminderPrefs } from './faithReminders'
import { ReminderNote, ToggleLine } from './ReminderNote'
import { DEFAULT_ZAKAT, ZAKAT_KEY, type ZakatPrefs } from './zakat'

/** Settings → Faith reminders: Jumu'ah, sunnah fasts, Islamic dates and the zakat date, in one place. */
export function FaithRemindersCard({ go }: { go: Go }) {
  const [profile] = useProfile()
  const [prefs, update] = usePref<FaithReminderPrefs>(FAITH_REMINDERS_KEY, DEFAULT_FAITH_REMINDERS)
  const [zakat, updateZakat] = usePref<ZakatPrefs>(ZAKAT_KEY, DEFAULT_ZAKAT)
  if (profile.faith !== 'islam') return null
  return (
    <Card title={t('Faith reminders')} icon={<Moon size={16} className="text-violet-500" />}>
      <div className="space-y-3">
        <ToggleLine title={t('Jumu’ah')} desc={t('Fridays, a nudge to head to the mosque')} checked={!!prefs.jumuah} onChange={(v) => void update({ jumuah: v ? '12:00' : '' })} />
        {prefs.jumuah && (
          <Field label={t('Jumu’ah reminder at')}>
            <input type="time" className="field" value={prefs.jumuah} onChange={(e) => e.target.value && void update({ jumuah: e.target.value })} />
          </Field>
        )}
        <ToggleLine title={t('Sunnah fasts')} desc={t('The evening before Mondays, Thursdays, the white days, Arafah and Ashura')} checked={prefs.fasts} onChange={(v) => void update({ fasts: v })} />
        <ToggleLine title={t('Islamic dates')} desc={t('The evening before Ramadan, the Eids, Dhul Hijjah and the new year')} checked={prefs.dates} onChange={(v) => void update({ dates: v })} />
        {(prefs.fasts || prefs.dates) && (
          <Field label={t('Evening reminders at')}>
            <input type="time" className="field" value={prefs.evening} onChange={(e) => e.target.value && void update({ evening: e.target.value })} />
          </Field>
        )}
        {zakat.date ? (
          <ToggleLine title={t('Zakat date')} desc={t('A week before your zakat year ends, and on the day')} checked={zakat.remind} onChange={(v) => void updateZakat({ remind: v })} />
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {tx('For a yearly zakat reminder, {link}.', {
              link: (
                <button type="button" className="font-medium text-accent-600 dark:text-accent-400" onClick={() => go('prayer', { tab: 'zakat' })}>
                  {t('set your zakat date')}
                </button>
              ),
            })}
          </p>
        )}
        <ReminderNote />
      </div>
    </Card>
  )
}
