import { ChevronRight, Footprints, Smartphone, Utensils, X } from 'lucide-react'
import { useEffect } from 'react'
import { Button, IconButton } from '../../components/ui'
import { t, tn } from '../../i18n'
import { todayKey } from '../../lib/dates'
import { useNow, useSetting, type Go } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { isAppleDevice } from '../school/leave'
import { pullHealthIfDue } from './appleHealthApi'
import { CoachCard } from './CoachCard'
import { useHealthDays, useMealsOn } from './data'
import { dayTotals } from './food'
import { useNutritionPrefs } from './foodStore'
import { SleepCard } from './SleepCard'
import { useCoach } from './useCoach'
import { WaterCard } from './WaterCard'

/** Health at a glance: Whoop coach, bedtime, water, food and steps. */
export function TodayView({ go }: { go: Go }) {
  const now = useNow(60_000)
  const today = todayKey(now)
  const [profile] = useProfile()
  const coach = useCoach(now)

  useEffect(() => {
    if (profile.appleHealth) void pullHealthIfDue()
  }, [profile.appleHealth])

  return (
    <div className="space-y-4">
      <AppleHint go={go} />
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
        {coach && <CoachCard state={coach} />}
        <SleepCard go={go} bedEarlier={coach?.advice.bedEarlier} />
        <WaterCard date={today} compact />
        <FoodSummary date={today} go={go} />
        {profile.appleHealth && <StepsToday date={today} go={go} />}
      </div>
    </div>
  )
}

function FoodSummary({ date, go }: { date: string; go: Go }) {
  const meals = useMealsOn(date)
  const [prefs] = useNutritionPrefs()
  const sum = dayTotals(meals)
  const calories = prefs.calorieGoal ? tn(prefs.calorieGoal, '{value} of {n} kcal', '{value} of {n} kcal', { value: sum.calories }) : tn(sum.calories, '{n} kcal', '{n} kcal')
  const protein = prefs.proteinGoal ? t('{n} of {goal} g protein', { n: sum.protein, goal: prefs.proteinGoal }) : t('{n} g protein', { n: sum.protein })
  return (
    <button type="button" onClick={() => go('health', { tab: 'food' })} className="card flex w-full items-center gap-3 p-4 text-start">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300">
        <Utensils size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{t('Food')}</span>
        <span className="block text-sm text-slate-500 dark:text-slate-400">
          {meals.length === 0 ? t('Nothing logged today. Tap to add a meal.') : `${calories} · ${protein}`}
        </span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
    </button>
  )
}

function StepsToday({ date, go }: { date: string; go: Go }) {
  const day = useHealthDays(date).find((d) => d.date === date)
  return (
    <button type="button" onClick={() => go('health', { tab: 'body' })} className="card flex w-full items-center gap-3 p-4 text-start">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
        <Footprints size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{day?.steps !== undefined ? tn(Math.round(day.steps), '{n} steps', '{n} steps') : t('Steps')}</span>
        <span className="block text-sm text-slate-500 dark:text-slate-400">
          {day?.steps !== undefined ? t('Today, from Apple Health') : t('Shows after your Apple Health Shortcut runs.')}
        </span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
    </button>
  )
}

/** On an iPhone or Mac with Apple Health off: a one-time offer to turn it on. */
function AppleHint({ go }: { go: Go }) {
  const [profile, setProfile] = useProfile()
  const [hint, setHint, loaded] = useSetting<{ dismissed: boolean }>('apple-health-hint', { dismissed: false })
  if (!loaded || hint.dismissed || profile.appleHealth || !isAppleDevice(navigator.userAgent)) return null
  return (
    <section className="card flex items-center gap-3 p-3">
      <Smartphone size={18} className="shrink-0 text-rose-500" />
      <p className="min-w-0 flex-1 text-sm text-slate-600 dark:text-slate-300">{t('Use Apple Health? Bring in your steps and weight.')}</p>
      <Button
        size="sm"
        variant="primary"
        onClick={() => {
          void setProfile({ appleHealth: true })
          go('health', { tab: 'body' })
        }}
      >
        {t('Turn on')}
      </Button>
      <IconButton label={t('Not now')} className="h-8 w-8" onClick={() => void setHint({ dismissed: true })}>
        <X size={15} />
      </IconButton>
    </section>
  )
}
