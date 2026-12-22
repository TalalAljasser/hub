import { Droplet, Minus } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, IconButton } from '../../components/ui'
import { t } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { useWaterOn } from './data'
import { WATER_STEPS, formatMl, readAmount } from './food'
import { addWater, addWaterWithUndo, useNutritionPrefs } from './foodStore'
import { Ring } from './Ring'

/** Water on a day: a ring towards your goal and quick buttons. */
export function WaterCard({ date, compact = false }: { date: string; compact?: boolean }) {
  const ml = useWaterOn(date) ?? 0
  const [prefs] = useNutritionPrefs()
  const [custom, setCustom] = useState('')
  const goal = Math.max(250, prefs.waterGoal)
  const left = goal - ml

  function addCustom() {
    const n = readAmount(custom, 5000)
    if (!n) return
    void addWaterWithUndo(date, n)
    setCustom('')
  }

  return (
    <Card title={t('Water')} icon={<Droplet size={16} className="text-sky-500" />}>
      <div className="flex items-center gap-4">
        <Ring value={ml / goal} size={compact ? 76 : 92} stroke={compact ? 8 : 9} color="text-sky-500">
          <span className="text-center leading-tight">
            <span className="block text-lg font-bold tabular-nums">{formatMl(ml)}</span>
            <span className="block text-xs text-slate-400 dark:text-slate-500">{t('of {goal}', { goal: formatMl(goal) })}</span>
          </span>
        </Ring>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-600 dark:text-slate-300">{left > 0 ? t('{amount} to go', { amount: formatMl(left) }) : t('Goal reached. Nice one.')}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {WATER_STEPS.map((n) => (
              <Button key={n} size="sm" onClick={() => void addWaterWithUndo(date, n)}>
                +{formatMl(n)}
              </Button>
            ))}
            {ml > 0 && (
              <IconButton label={t('Take away {amount}', { amount: formatMl(WATER_STEPS[0]) })} className="h-8 w-8" onClick={() => void addWater(date, -WATER_STEPS[0])}>
                <Minus size={15} />
              </IconButton>
            )}
          </div>
          {!compact && (
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                addCustom()
              }}
            >
              <input
                className="field w-24 py-1.5"
                inputMode="numeric"
                value={custom}
                onChange={(e) => setCustom(normalizeDigits(e.target.value).replace(/[^\d]/g, ''))}
                placeholder={t('ml')}
                aria-label={t('Other amount in ml')}
                enterKeyHint="done"
              />
              <Button type="submit" size="sm" disabled={!readAmount(custom)}>
                {t('Add')}
              </Button>
            </form>
          )}
        </div>
      </div>
    </Card>
  )
}
