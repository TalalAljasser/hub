import { useState } from 'react'
import { Field, Segmented, Sheet, cx } from '../../components/ui'
import { formatNumber, t } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { useSetting } from '../../lib/hooks'
import { formatKg } from './format'
import { BARS, platesFor } from './progress'

/** Plate colours (competition style), by kg. */
const PLATE: Record<number, string> = {
  25: 'bg-rose-500 h-16',
  20: 'bg-sky-500 h-16',
  15: 'bg-amber-400 h-14',
  10: 'bg-emerald-500 h-12',
  5: 'bg-slate-100 ring-1 ring-slate-300 dark:bg-slate-200 h-10',
  2.5: 'bg-slate-700 dark:bg-slate-500 h-8',
  1.25: 'bg-slate-400 h-7',
}

/** What to load on each side of the bar for a weight. */
export function PlatesSheet({ initial, onClose }: { initial?: number; onClose: () => void }) {
  const [saved, setSaved] = useSetting<{ bar: number }>('plates', { bar: 20 })
  const [text, setText] = useState(initial ? String(initial) : '')
  const target = Number(text.replace(',', '.'))
  const valid = Number.isFinite(target) && target > 0 && target <= 1000
  const load = valid ? platesFor(target, saved.bar) : null

  return (
    <Sheet open onClose={onClose} title={t('Plates')}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-32">
            <Field label={t('Total weight (kg)')}>
              <input
                className="field tabular-nums"
                inputMode="decimal"
                value={text}
                onChange={(e) => setText(normalizeDigits(e.target.value).replace(/[^\d.,]/g, ''))}
                placeholder={t('e.g. 100')}
                autoFocus
              />
            </Field>
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Bar')}</span>
            <Segmented value={String(saved.bar)} onChange={(v) => void setSaved({ bar: Number(v) })} options={BARS.map((b) => ({ value: String(b), label: formatKg(b) }))} />
          </div>
        </div>
        {!load ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('Type the weight you want on the bar.')}</p>
        ) : load.off < 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('That’s less than the bar ({weight}).', { weight: formatKg(saved.bar) })}</p>
        ) : (
          <div>
            <p className="text-sm font-semibold">{t('Each side')}</p>
            {load.perSide.length === 0 ? (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('Just the bar.')}</p>
            ) : (
              <>
                <div className="mt-2 flex items-center gap-1" aria-hidden>
                  <span className="h-3 w-8 rounded-s bg-slate-300 dark:bg-slate-600" />
                  {load.perSide.map((p, i) => (
                    <span key={i} className={cx('flex w-6 items-center justify-center rounded', PLATE[p] ?? 'h-10 bg-slate-400')} />
                  ))}
                  <span className="h-3 w-5 rounded-e bg-slate-300 dark:bg-slate-600" />
                </div>
                <p className="mt-2 text-lg font-semibold tabular-nums">{t('{n} kg', { n: load.perSide.map((p) => formatNumber(p, { maximumFractionDigits: 2 })).join(' + ') })}</p>
              </>
            )}
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {load.off > 0
                ? t('That makes {total}, {short} short (the smallest plates are {smallest}).', { total: formatKg(load.total), short: formatKg(load.off), smallest: formatKg(1.25) })
                : t('That makes {total} with the bar.', { total: formatKg(load.total) })}
            </p>
          </div>
        )}
      </div>
    </Sheet>
  )
}
