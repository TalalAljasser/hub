import { Bug } from 'lucide-react'
import { useState } from 'react'
import { Card, Toggle } from '../../components/ui'
import { t } from '../../i18n'
import { crashReportsOn, setCrashReports } from '../../lib/crash'
import { SettingRow } from './ProfileCards'

/** Opt-in crash reports for this device. */
export function CrashReportsCard() {
  const [on, setOn] = useState(crashReportsOn)
  return (
    <Card title={t('Crash reports')} icon={<Bug size={16} className="text-slate-500" />}>
      <SettingRow
        title={t('Send crash reports')}
        desc={t('When something breaks, send the error and which part of the app it was in, so it can be fixed. Never your data. Kept for 3 days. Only on this device.')}
        control={
          <Toggle
            label={t('Send crash reports')}
            checked={on}
            onChange={(v) => {
              setCrashReports(v)
              setOn(v)
            }}
          />
        }
      />
    </Card>
  )
}
