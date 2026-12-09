import { HeartPulse, LayoutList, UserRound } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Card, Toggle } from '../../components/ui'
import { APP_NAME } from '../../config'
import { msg, t } from '../../i18n'
import { DEFAULT_MONEY_PREFS, usePref, type MoneyPrefs } from '../../lib/prefs'
import { useProfile, type MusicApp, type Profile } from '../../lib/profile'
import { platform } from '../../platform'
import { MUSIC_SERVICES, SERVICE_NAME } from '../connect/music'
import { saveName } from './actions'
import { CurrencySelect } from './CurrencySelect'
import { OPTIONAL_SECTIONS, isSectionOn, sectionPatch } from './sections'

/*
 * Settings → You and What's in Hub: everything first-run setup asked, to change later.
 * Where you live has its own card, LocationCard.tsx (Settings → You → Location).
 */

export function SettingRow({ title, desc, control }: { title: ReactNode; desc?: ReactNode; control: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {desc && <p className="text-xs text-slate-500 dark:text-slate-400">{desc}</p>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
}

export function YouCard() {
  const [p, setP] = useProfile()
  const [money, setMoney] = usePref<MoneyPrefs>('money', DEFAULT_MONEY_PREFS)
  // null: not being edited, so it follows the saved name (which can change on another device).
  const [typed, setName] = useState<string | null>(null)
  const name = typed ?? p.name

  return (
    <Card title={t('You')} icon={<UserRound size={16} className="text-accent-500" />}>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <label className="block pb-3">
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{t('Your name')}</span>
          <input
            className="field"
            value={name}
            autoComplete="given-name"
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              if (name.trim() !== p.name) void saveName(name, p.name)
              setName(null)
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            placeholder={t('For greetings and signing emails')}
          />
        </label>
        <SettingRow
          title={t('Main currency')}
          desc={t('Totals and budgets in Money.')}
          control={<CurrencySelect className="w-40 py-1.5 sm:w-56" label={t('Main currency')} value={money.currency} onChange={(currency) => void setMoney({ currency })} />}
        />
        <SettingRow
          title={t('Second currency')}
          desc={t('Shown alongside, e.g. a home currency while you study abroad.')}
          control={<CurrencySelect className="w-40 py-1.5 sm:w-56" label={t('Second currency')} none={t('None')} value={p.secondCurrency} onChange={(secondCurrency) => void setP({ secondCurrency })} />}
        />
      </div>
    </Card>
  )
}

/** Service names are brands; 'No music buttons' is msg() text (shown with t()). */
const MUSIC_CHOICES: { value: MusicApp; label: string }[] = [...MUSIC_SERVICES.map((s) => ({ value: s as MusicApp, label: SERVICE_NAME[s] })), { value: 'none', label: msg('No music buttons') }]

export function WhatsInHubCard() {
  const [p, setP] = useProfile()
  const set = (patch: Partial<Profile>) => {
    platform.haptic()
    void setP(patch)
  }
  return (
    <Card title={t('What’s in {app}', { app: APP_NAME })} icon={<LayoutList size={16} className="text-accent-500" />}>
      <p className="mb-1 text-sm text-slate-500 dark:text-slate-400">{t('Same on all your devices. Anything turned off is hidden everywhere; nothing is deleted.')}</p>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {OPTIONAL_SECTIONS.map((s) => (
          <SettingRow
            key={s.route}
            title={t(s.title)}
            desc={t(s.desc)}
            control={<Toggle label={t(s.title)} checked={isSectionOn(p, s.route)} onChange={(on) => set(sectionPatch(s.route, on))} />}
          />
        ))}
        <SettingRow
          title={
            <span className="flex items-center gap-1.5">
              <HeartPulse size={14} className="text-rose-500" /> Whoop
            </span>
          }
          desc={t('Recovery, sleep and strain from your Whoop band.')}
          control={<Toggle label="Whoop" checked={p.whoop} onChange={(whoop) => set({ whoop })} />}
        />
        <SettingRow
          title={
            <span className="flex items-center gap-1.5">
              <HeartPulse size={14} className="text-rose-500" /> Apple Health
            </span>
          }
          desc={t('Steps, sleep and weight from your iPhone, through a Shortcut.')}
          control={<Toggle label="Apple Health" checked={p.appleHealth} onChange={(appleHealth) => set({ appleHealth })} />}
        />
        <SettingRow
          title={t('Music app')}
          desc={t('Playlist buttons on the hub open in it.')}
          control={
            <select className="field w-40 py-1.5 sm:w-48" aria-label={t('Music app')} value={p.music} onChange={(e) => set({ music: e.target.value as MusicApp })}>
              {MUSIC_CHOICES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.value === 'none' ? t(m.label) : m.label}
                </option>
              ))}
            </select>
          }
        />
      </div>
    </Card>
  )
}
