import { Sparkles, Zap } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, cx } from '../../components/ui'
import { AI_CONFIGURED, aiText, dataBlock, nowForAi } from '../../lib/ai'
import { useOnline } from '../../lib/hooks'
import { haptic } from '../../lib/haptics'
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

const SYSTEM = `You're a friendly, careful fitness coach inside a personal organiser app. The <today> block has the person's Whoop numbers for today, their usual numbers, the app's own rule-based advice and their next planned workout.
Give advice for today's training and tonight's sleep: at most three short bullet points, each one sentence, starting with "• ". Be specific (e.g. what to swap the planned workout for, how hard to go). Agree with the app's advice unless the numbers clearly say otherwise.
Don't diagnose anything. If the numbers look unusual, suggest taking it easy and seeing a doctor if they feel unwell. Plain text in British English, no headings.`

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
        system: SYSTEM,
        prompt: `It's ${nowForAi()}.\n\n${dataBlock('today', {
          recovery: Math.round(input.recovery),
          hrvMs: input.hrv,
          restingHr: input.rhr,
          usual: input.usual ?? 'not enough history yet',
          sleptHours: input.sleepHours,
          neededHours: input.needHours,
          strainSoFar: input.strain,
          appAdvice: { level: advice.level, headline: advice.headline, points: advice.points, bedEarlierMinutes: advice.bedEarlier },
          nextPlannedWorkout: next ? { name: next.name, exercises: next.exercises } : null,
        })}`,
        maxTokens: 600,
      })
      setAnswer(text.trim())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t ask Claude.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="Coach" icon={<Zap size={16} className="text-amber-500" />}>
      <span className={cx('inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[advice.level])}>{advice.headline}</span>
      <p className="mt-2 font-medium">{advice.points[0]}</p>
      <ul className="mt-1.5 space-y-1 text-sm text-slate-600 dark:text-slate-300">
        {advice.points.slice(1).map((p) => (
          <li key={p}>{p}</li>
        ))}
        {advice.bedEarlier > 0 && <li>Go to bed about {formatHours(advice.bedEarlier / 60)} earlier tonight.</li>}
      </ul>
      {answer ? (
        <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60">
          <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Sparkles size={12} /> Claude’s take
          </p>
          <p className="whitespace-pre-line text-slate-700 dark:text-slate-200">{answer}</p>
        </div>
      ) : (
        AI_CONFIGURED && (
          <Button size="sm" className="mt-3" onClick={() => void ask()} disabled={busy || !online}>
            <Sparkles size={14} /> {busy ? 'Asking Claude…' : online ? 'Ask Claude' : 'Ask Claude (offline)'}
          </Button>
        )
      )}
      {error && <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      <p className="mt-3 text-xs text-slate-400 dark:text-slate-500">General guidance from your numbers, not medical advice.</p>
    </Card>
  )
}
