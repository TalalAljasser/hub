import { useState } from 'react'
import { Button, Field, Segmented, Sheet } from '../../components/ui'
import { formatNumber, t } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { haptic } from '../../lib/haptics'
import type { QuranPrefs, TextSize } from './quran'
import { RECITERS, TRANSLATIONS } from './quranApi'

/** Translation, reciter, text size, and jumping to an ayah. */
export function ReaderSettings({
  prefs,
  update,
  ayahs,
  onGo,
  onClose,
}: {
  prefs: QuranPrefs
  update: (patch: Partial<QuranPrefs>) => Promise<void>
  ayahs: number
  onGo: (ayah: number) => void
  onClose: () => void
}) {
  const [jump, setJump] = useState('')
  const n = Number(jump)
  const valid = Number.isInteger(n) && n >= 1 && n <= ayahs

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Reading')}
      footer={
        <>
          <span className="text-xs text-slate-500 dark:text-slate-400">{t('Text and translations from alquran.cloud')}</span>
          <Button variant="primary" onClick={onClose}>
            {t('Done')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) onGo(n)
          }}
        >
          <div className="flex-1">
            <Field label={t('Go to ayah')}>
              <input className="field" type="text" inputMode="numeric" placeholder={`${formatNumber(1)}–${formatNumber(ayahs)}`} value={jump} onChange={(e) => setJump(normalizeDigits(e.target.value).replace(/[^\d]/g, ''))} />
            </Field>
          </div>
          <Button type="submit" disabled={!valid}>
            {t('Go')}
          </Button>
        </form>

        <Field label={t('Translation')}>
          <select className="field" value={prefs.translation} onChange={(e) => void update({ translation: e.target.value })}>
            {TRANSLATIONS.map((x) => (
              <option key={x.id || 'none'} value={x.id}>
                {/* The English translations go by their own names. */}
                {x.id ? x.name : t(x.name)}
              </option>
            ))}
          </select>
        </Field>

        <Field label={t('Reciter')} hint={t('Recitations play ayah by ayah and need the internet.')}>
          <select className="field" value={prefs.reciter} onChange={(e) => void update({ reciter: e.target.value })}>
            {RECITERS.map((r) => (
              <option key={r.id} value={r.id}>
                {t(r.name)}
              </option>
            ))}
          </select>
        </Field>

        <div>
          <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t('Text size')}</p>
          <Segmented<TextSize>
            value={prefs.size}
            onChange={(size) => {
              haptic()
              void update({ size })
            }}
            options={[
              { value: 's', label: t('Small') },
              { value: 'm', label: t('Medium') },
              { value: 'l', label: t('Large') },
              { value: 'xl', label: t('Larger') },
            ]}
          />
        </div>
      </div>
    </Sheet>
  )
}
