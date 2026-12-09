import { Keyboard, Sparkles } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, Card, Toggle } from '../../components/ui'
import { haptic, hapticsOn, setHapticsOn } from '../../lib/haptics'
import { useProfile } from '../../lib/profile'
import { celebrate, celebrationsOn, setCelebrationsOn } from './celebrate'
import { usePrayerSettings } from './dayData'
import { openSheet } from './sheetStore'
import { useFeel } from './useTimeOfDay'

/** Settings → Feel: haptics, colours through the day, celebrations and keyboard shortcuts. */
export function FeelCard() {
  const [haptics, setHaptics] = useState(hapticsOn)
  const [party, setParty] = useState(celebrationsOn)
  const [feel, setFeel] = useFeel()
  const [profile] = useProfile()
  const { settings } = usePrayerSettings()
  const located = typeof settings.lat === 'number' && typeof settings.lng === 'number'
  const faith = profile.faith === 'islam'

  return (
    <Card title="Feel" icon={<Sparkles size={16} className="text-accent-500" />}>
      <div className="space-y-4">
        <Row
          title="Haptics"
          desc="Little taps you can feel when you tick, toggle and swipe (this device)."
          control={
            <Toggle
              label="Haptics"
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
          title="Colours through the day"
          desc={
            `The accent and the top of the hub shift gently from dawn to night, ${faith ? 'following prayer times' : 'following sunrise and sunset'}.` +
            (located ? '' : ' Set your location under Prayer times for exact times.')
          }
          control={<Toggle label="Colours through the day" checked={feel.timeOfDay} onChange={(on) => void setFeel({ timeOfDay: on })} />}
        />
        <Row
          title="Celebrations"
          desc="A little confetti when you clear your day, close your rings or finish a routine."
          control={
            <Toggle
              label="Celebrations"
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
            title="Keyboard shortcuts"
            desc="N for a new task, G then M for Money, ⌘K for search and commands."
            control={
              <Button size="sm" onClick={() => openSheet({ kind: 'shortcuts' })}>
                <Keyboard size={14} /> Show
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
