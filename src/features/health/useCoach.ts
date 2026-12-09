import { dayKeyOf, todayKey } from '../../lib/dates'
import { useProfile } from '../../lib/profile'
import { useWhoop, type WhoopSummary } from '../../lib/whoop'
import { baselineOf, coach, type CoachAdvice, type CoachInput } from './coach'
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
  const today = todayKey(now)
  const r = data.recovery
  if (!profile.whoop || !data.connected || !r || dayKeyOf(r.date) !== today) return null
  const sleepToday = data.sleep && dayKeyOf(data.sleep.date) === today ? data.sleep : undefined
  const input: CoachInput = {
    recovery: r.score,
    hrv: r.hrv,
    rhr: r.rhr,
    sleepHours: sleepToday?.hours,
    needHours: sleepToday?.needHours,
    strain: data.strain && dayKeyOf(data.strain.date) === today ? data.strain.score : undefined,
    usual: baselineOf(history, today),
  }
  return { advice: coach(input), input, data }
}
