import { useState } from 'react'
import { Button, Field, Segmented, Sheet } from '../../components/ui'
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
      title="Reading"
      footer={
        <>
          <span className="text-xs text-slate-500 dark:text-slate-400">Text and translations from alquran.cloud</span>
          <Button variant="primary" onClick={onClose}>
            Done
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
            <Field label="Go to ayah">
              <input className="field" type="number" inputMode="numeric" min={1} max={ayahs} placeholder={`1–${ayahs}`} value={jump} onChange={(e) => setJump(e.target.value)} />
            </Field>
          </div>
          <Button type="submit" disabled={!valid}>
            Go
          </Button>
        </form>

        <Field label="Translation">
          <select className="field" value={prefs.translation} onChange={(e) => void update({ translation: e.target.value })}>
            {TRANSLATIONS.map((t) => (
              <option key={t.id || 'none'} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Reciter" hint="Recitations play ayah by ayah and need the internet.">
          <select className="field" value={prefs.reciter} onChange={(e) => void update({ reciter: e.target.value })}>
            {RECITERS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </Field>

        <div>
          <p className="mb-1 text-xs font-medium text-slate-500 dark:text-slate-400">Text size</p>
          <Segmented<TextSize>
            value={prefs.size}
            onChange={(size) => {
              haptic()
              void update({ size })
            }}
            options={[
              { value: 's', label: 'Small' },
              { value: 'm', label: 'Medium' },
              { value: 'l', label: 'Large' },
              { value: 'xl', label: 'Larger' },
            ]}
          />
        </div>
      </div>
    </Sheet>
  )
}
