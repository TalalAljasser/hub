import { HeartPulse } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card, Field, Toggle } from '../../components/ui'
import { t, tn } from '../../i18n'
import { useProfile } from '../../lib/profile'
import { TRAVEL_CHOICES, useSchoolPrefs } from '../school/prefs'
import { FoodGoals } from './FoodGoals'
import { SleepAdjust } from './SleepCard'

/** Settings → School and health: leave-by alerts, sleep, food goals and Apple Health. */
export function SchoolHealthSettings() {
  const [profile, setProfile] = useProfile()
  const [school, setSchool] = useSchoolPrefs()
  return (
    <Card title={t('School and health')} icon={<HeartPulse size={16} className="text-rose-500" />}>
      <div className="space-y-5">
        {profile.student && (
          <Section title={t('Leave-by alerts')}>
            <Row label={t('Remind me when it’s time to leave for classes, exams and events with a place')}>
              <Toggle checked={school.leaveBy} onChange={(v) => void setSchool({ leaveBy: v })} label={t('Leave-by alerts')} />
            </Row>
            <div className="mt-2 max-w-xs">
              <Field label={t('Usual time to get anywhere')} hint={t('A course can have its own (edit the course).')}>
                <select className="field" value={String(school.travelMinutes)} onChange={(e) => void setSchool({ travelMinutes: Number(e.target.value) })}>
                  {[...new Set([...TRAVEL_CHOICES, school.travelMinutes])]
                    .sort((a, b) => a - b)
                    .map((m) => (
                      <option key={m} value={String(m)}>
                        {tn(m, '{n} min', '{n} min')}
                      </option>
                    ))}
                </select>
              </Field>
            </div>
          </Section>
        )}
        <Section title={t('Sleep')}>
          <SleepAdjust />
        </Section>
        <Section title={t('Daily goals')}>
          <FoodGoals />
        </Section>
        <Section title="Apple Health">
          <Row label={t('Bring in steps, weight and more with an iPhone Shortcut (set up in Health → Body)')}>
            <Toggle checked={profile.appleHealth} onChange={(v) => void setProfile({ appleHealth: v })} label="Apple Health" />
          </Row>
        </Section>
      </div>
    </Card>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">{title}</h3>
      {children}
    </section>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-slate-600 dark:text-slate-300">{label}</span>
      {children}
    </div>
  )
}
