import { BatteryLow, Feather, X } from 'lucide-react'
import { Button, cx } from '../../components/ui'
import { t } from '../../i18n'

/** The "Low energy" switch above Today (see useLowEnergy). */
export function LowEnergyToggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => onChange(!on)}
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition',
        on
          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-500/60 dark:bg-emerald-500/15 dark:text-emerald-200'
          : 'border-slate-200 text-slate-500 hover:border-slate-300 dark:border-slate-700 dark:text-slate-400',
      )}
    >
      <Feather size={13} /> {t('Low energy')}
    </button>
  )
}

/** Shown when Whoop recovery is in the red today. */
export function LowEnergySuggestion({ score, onYes, onNo }: { score: number; onYes: () => void; onNo: () => void }) {
  return (
    <div className="mb-3 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm dark:border-amber-500/30 dark:bg-amber-500/10">
      <BatteryLow size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-amber-900 dark:text-amber-100">{t('Recovery is {score}% today', { score })}</p>
        <p className="text-amber-800/80 dark:text-amber-200/80">{t('Go easy? Low-energy mode puts the easy tasks first.')}</p>
        <Button size="sm" variant="primary" className="mt-2" onClick={onYes}>
          <Feather size={14} /> {t('Turn it on')}
        </Button>
      </div>
      <button type="button" aria-label={t('Not today')} className="rounded p-1 text-amber-700/70 hover:text-amber-900 dark:text-amber-300/70" onClick={onNo}>
        <X size={16} />
      </button>
    </div>
  )
}
