import { BellRing } from 'lucide-react'
import type { ReactNode } from 'react'
import { Card, Toggle } from '../../components/ui'
import { useSetting } from '../../lib/hooks'
import { DEFAULT_PRAYER, hasLocation, type PrayerSettings } from '../../lib/prayer'
import { DEFAULT_ALERTS, useLifeAlerts } from './alerts'

// 16px on phones: iOS zooms the page into any smaller input when it's tapped.
const input =
  'w-28 rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-none md:text-sm focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20 dark:border-slate-700 dark:bg-slate-900'

function Row({ title, desc, control }: { title: string; desc?: ReactNode; control: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {desc && <p className="text-xs text-slate-500 dark:text-slate-400">{desc}</p>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}

function TimeToggle({ label, value, fallback, onChange }: { label: string; value: string; fallback: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      {value && <input type="time" aria-label={`${label} time`} value={value} onChange={(e) => e.target.value && onChange(e.target.value)} className={input} />}
      <Toggle label={label} checked={!!value} onChange={(on) => onChange(on ? fallback : '')} />
    </div>
  )
}

/** Settings → Life alerts: the rain alert, get-in-touch nudges and trip reminders. */
export function LifeAlertsCard() {
  const [a, setA] = useLifeAlerts()
  const [prayer] = useSetting<PrayerSettings>('prayer', DEFAULT_PRAYER)
  const located = hasLocation(prayer)

  return (
    <Card title="Life alerts" icon={<BellRing size={16} className="text-sky-500" />}>
      <p className="mb-1 text-sm text-slate-500 dark:text-slate-400">Same on all your devices.</p>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <Row
          title="Rain alert"
          desc={
            !a.rain ? (
              'Off'
            ) : located ? (
              'On days rain is likely, with when it starts.'
            ) : (
              <span className="text-amber-700 dark:text-amber-300">Needs your location: set it under Prayer times.</span>
            )
          }
          control={<TimeToggle label="Rain alert" value={a.rain} fallback={DEFAULT_ALERTS.rain} onChange={(rain) => void setA({ rain })} />}
        />
        <Row
          title="Get in touch"
          desc={a.nudges ? 'When it’s time to catch up with someone (set how often on each person).' : 'Off'}
          control={<TimeToggle label="Get in touch nudges" value={a.nudges} fallback={DEFAULT_ALERTS.nudges} onChange={(nudges) => void setA({ nudges })} />}
        />
        <Row title="Trips" desc="Pack the evening before, check in a day ahead, and before each flight." control={<Toggle label="Trip reminders" checked={a.trips} onChange={(trips) => void setA({ trips })} />} />
      </div>
    </Card>
  )
}
