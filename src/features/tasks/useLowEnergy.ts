import { useSetting } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { lowRecovery } from './logic'

/**
 * Low-energy mode: Today puts easy tasks first and hard ones last. It's on for one day
 * (per device). With Whoop on, a red recovery suggests it; without Whoop it's a switch.
 */

interface EnergyState {
  /** The day it's on for ('' = off) */
  on: string
  /** The day the suggestion was waved away */
  dismissed: string
}

const KEY = 'tasks-energy'

export function useLowEnergy(today: string) {
  const [state, update] = useSetting<EnergyState>(KEY, { on: '', dismissed: '' })
  const [profile] = useProfile()
  // The cached Whoop summary (Health keeps it fresh); read only, so Tasks never calls Whoop.
  const [whoop] = useSetting<{ recovery?: { score: number; date: string } }>('whoop-cache', {})
  const on = state.on === today
  const recovery = profile.whoop ? lowRecovery(whoop.recovery, today) : null
  return {
    on,
    setOn: (v: boolean) => void update({ on: v ? today : '' }),
    /** Today's low recovery score when it's worth suggesting the mode, else null. */
    suggest: !on && state.dismissed !== today ? recovery : null,
    dismiss: () => void update({ dismissed: today }),
  }
}
