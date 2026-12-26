import { Monitor, Moon, Sun } from 'lucide-react'
import { Segmented, cx } from '../../components/ui'
import { t } from '../../i18n'
import type { Theme } from '../../lib/hooks'
import { PALETTES, type PaletteId } from '../../lib/palette'
import { platform } from '../../platform'

export interface ThemeProps {
  theme: Theme
  setTheme: (t: Theme) => void
  palette: PaletteId
  setPalette: (p: PaletteId) => void
}

/** Colour theme and light/dark, used in Settings and first-run setup. */
export function ThemePicker({ theme, setTheme, palette, setPalette }: ThemeProps) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {PALETTES.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              platform.haptic()
              setPalette(p.id)
            }}
            aria-pressed={palette === p.id}
            className={cx(
              'rounded-xl border p-2 text-start transition active:scale-[0.98]',
              palette === p.id ? 'border-accent-500 ring-2 ring-accent-500/30' : 'border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600',
            )}
          >
            <span className="flex h-14 overflow-hidden rounded-lg">
              <Swatch colors={p.light} />
              <Swatch colors={p.dark} />
            </span>
            <span className="mt-1.5 block text-sm font-semibold">{t(p.name)}</span>
            <span className="block text-xs leading-snug text-slate-500 dark:text-slate-400">{t(p.blurb)}</span>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-slate-600 dark:text-slate-300">{t('Light or dark')}</span>
        <Segmented
          value={theme}
          onChange={(v) => {
            platform.haptic()
            setTheme(v)
          }}
          options={[
            { value: 'system', label: <span className="flex items-center gap-1.5"><Monitor size={14} /> {t('Auto')}</span> },
            { value: 'light', label: <span className="flex items-center gap-1.5"><Sun size={14} /> {t('Light')}</span> },
            { value: 'dark', label: <span className="flex items-center gap-1.5"><Moon size={14} /> {t('Dark')}</span> },
          ]}
        />
      </div>
    </div>
  )
}

/** Half of a palette preview: background, a card, and an accent dot. */
function Swatch({ colors: [bg, card, accent] }: { colors: [string, string, string] }) {
  return (
    <span className="flex flex-1 items-center justify-center" style={{ background: bg }}>
      <span className="flex h-7 w-9 items-center justify-center rounded-md shadow-sm" style={{ background: card }}>
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: accent }} />
      </span>
    </span>
  )
}
