import { todayKey } from '../../lib/dates'
import { useProfile } from '../../lib/profile'
import { useWhoop, type WhoopSummary } from '../../lib/whoop'
import { coach, coachInput, type CoachAdvice, type CoachInput } from './coach'
import { useWhoopHistory } from './data'

export interface CoachState {
  advice: CoachAdvice
  input: CoachInput
  data: WhoopSummary
}

/** Today's advice from Whoop, or null (Whoop off, not connected, or no recovery today yet). */
export function useCoach(now: Date): CoachState | null {
  const [profile] = useProfile()
  const { data } = useWhoop(profile.whoop)
  const history = useWhoopHistory()
  const input = profile.whoop ? coachInput(data, history, todayKey(now)) : null
  if (!input) return null
  return { advice: coach(input), input, data }
}
