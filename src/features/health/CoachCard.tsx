import { Sparkles, Zap } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, cx } from '../../components/ui'
import { t } from '../../i18n'
import { AI_CONFIGURED, aiText, nowForAi } from '../../lib/ai'
import { useOnline } from '../../lib/hooks'
import { haptic } from '../../lib/haptics'
import { aiErrorText } from '../ai/status'
import type { CoachLevel } from './coach'
import { useTemplates, useWorkouts } from './data'
import { formatHours } from './recovery'
import type { CoachState } from './useCoach'
import { nextTemplate } from './workouts'

const TONE: Record<CoachLevel, string> = {
  push: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  normal: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  easy: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  rest: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
}

/** What to do today, from Whoop's recovery, HRV, resting heart rate, sleep and strain. */
export function CoachCard({ state }: { state: CoachState }) {
  const { advice, input } = state
  const online = useOnline()
  const templates = useTemplates()
  const workouts = useWorkouts()
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function ask() {
    haptic()
    setBusy(true)
    setError('')
    try {
      const next = nextTemplate(templates, workouts)
      const text = await aiText({
        feature: 'coach',
        data: {
          now: nowForAi(),
          today: {
          recovery: Math.round(input.recovery),
          hrvMs: input.hrv,
          restingHr: input.rhr,
          usual: input.usual ?? 'not enough history yet',
          sleptHours: input.sleepHours,
          neededHours: input.needHours,
          strainSoFar: input.strain,
          appAdvice: { level: advice.level, headline: advice.headline, points: advice.points, bedEarlierMinutes: advice.bedEarlier },
          nextPlannedWorkout: next ? { name: next.name, exercises: next.exercises.slice(0, 20) } : null,
          },
        },
      })
      setAnswer(text.trim())
    } catch (e) {
      setError(aiErrorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={t('Coach')} icon={<Zap size={16} className="text-amber-500" />}>
      <span className={cx('inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[advice.level])}>{advice.headline}</span>
      <p className="mt-2 font-medium">{advice.points[0]}</p>
      <ul className="mt-1.5 space-y-1 text-sm text-slate-600 dark:text-slate-300">
        {advice.points.slice(1).map((p) => (
          <li key={p}>{p}</li>
        ))}
        {advice.bedEarlier > 0 && <li>{t('Go to bed about {time} earlier tonight.', { time: formatHours(advice.bedEarlier / 60) })}</li>}
      </ul>
      {answer ? (
        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
          <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Sparkles size={12} /> {t('Claude’s take')}
          </p>
          <p className="whitespace-pre-line text-slate-700 dark:text-slate-200">{answer}</p>
        </div>
      ) : (
        AI_CONFIGURED && (
          <Button size="sm" className="mt-3" onClick={() => void ask()} disabled={busy || !online}>
            <Sparkles size={14} /> {busy ? t('Asking Claude…') : online ? t('Ask Claude') : t('Ask Claude (offline)')}
          </Button>
        )
      )}
      {error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">{t('General guidance from your numbers, not medical advice.')}</p>
    </Card>
  )
}
