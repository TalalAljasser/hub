import { Keyboard, Sparkles } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, Card, Toggle } from '../../components/ui'
import { t } from '../../i18n'
import { haptic, hapticsOn, setHapticsOn } from '../../lib/haptics'
import { useProfile } from '../../lib/profile'
import { useLocation } from '../profile/useLocation'
import { celebrate, celebrationsOn, setCelebrationsOn } from './celebrate'
import { openSheet } from './sheetStore'
import { useFeel } from './useTimeOfDay'

/** Settings → Feel: haptics, colours through the day, celebrations and keyboard shortcuts. */
export function FeelCard() {
  const [haptics, setHaptics] = useState(hapticsOn)
  const [party, setParty] = useState(celebrationsOn)
  const [feel, setFeel] = useFeel()
  const [profile] = useProfile()
  const { located, loaded } = useLocation()
  const faith = profile.faith === 'islam'
  const follows = faith
    ? t('The accent and the top of the hub shift gently from dawn to night, following prayer times.')
    : t('The accent and the top of the hub shift gently from dawn to night, following sunrise and sunset.')
  const needsPlace = loaded && !located ? t('Set your location in Settings → You → Location for exact times.') : ''

  return (
    <Card title={t('Feel')} icon={<Sparkles size={16} className="text-accent-500" />}>
      <div className="space-y-4">
        <Row
          title={t('Haptics')}
          desc={t('Little taps you can feel when you tick, toggle and swipe (this device).')}
          control={
            <Toggle
              label={t('Haptics')}
              checked={haptics}
              onChange={(on) => {
                setHapticsOn(on)
                setHaptics(on)
                if (on) haptic('success')
              }}
            />
          }
        />
        <Row
          title={t('Colours through the day')}
          desc={needsPlace ? `${follows} ${needsPlace}` : follows}
          control={<Toggle label={t('Colours through the day')} checked={feel.timeOfDay} onChange={(on) => void setFeel({ timeOfDay: on })} />}
        />
        <Row
          title={t('Celebrations')}
          desc={t('A little confetti when you clear your day, close your rings or finish a routine.')}
          control={
            <Toggle
              label={t('Celebrations')}
              checked={party}
              onChange={(on) => {
                setCelebrationsOn(on)
                setParty(on)
                if (on) celebrate()
              }}
            />
          }
        />
        <div className="hidden md:block">
          <Row
            title={t('Keyboard shortcuts')}
            desc={t('N for a new task, G then M for Money, ⌘K for search and commands.')}
            control={
              <Button size="sm" onClick={() => openSheet({ kind: 'shortcuts' })}>
                <Keyboard size={14} /> {t('Show')}
              </Button>
            }
          />
        </div>
      </div>
    </Card>
  )
}

function Row({ title, desc, control }: { title: string; desc: string; control: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">{desc}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}
