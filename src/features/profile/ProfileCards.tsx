import { HeartPulse, LayoutList, MapPin, UserRound } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button, Card, Sheet, Toggle } from '../../components/ui'
import { toast } from '../../components/Toast'
import { DEFAULT_MONEY_PREFS, usePref, type MoneyPrefs } from '../../lib/prefs'
import { useProfile, type MusicApp, type Profile } from '../../lib/profile'
import { platform } from '../../platform'
import { MUSIC_SERVICES, SERVICE_NAME } from '../connect/music'
import { homeOf, locatedHome, saveName } from './actions'
import { CurrencySelect } from './CurrencySelect'
import { setHome, setHomeByName } from './location'
import { PlacePicker, PlaceText } from './PlacePicker'
import { OPTIONAL_SECTIONS, isSectionOn, sectionPatch } from './sections'

/* Settings → You and What's in Hub: everything first-run setup asked, to change later. */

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
  const [placing, setPlacing] = useState(false)
  const home = homeOf(p)

  return (
    <Card title="You" icon={<UserRound size={16} className="text-accent-500" />}>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <label className="block pb-3">
          <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Your name</span>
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
            placeholder="For greetings and signing emails"
          />
        </label>
        <SettingRow
          title="Where you live"
          desc={<PlaceText place={home} empty="Not set: used for weather, prayer times and local extras." />}
          control={
            <Button size="sm" onClick={() => setPlacing(true)}>
              <MapPin size={14} /> {home ? 'Change' : 'Set'}
            </Button>
          }
        />
        <SettingRow
          title="Main currency"
          desc="Totals and budgets in Money."
          control={<CurrencySelect className="w-40 py-1.5 sm:w-56" label="Main currency" value={money.currency} onChange={(currency) => void setMoney({ currency })} />}
        />
        <SettingRow
          title="Second currency"
          desc="Shown alongside, e.g. a home currency while you study abroad."
          control={<CurrencySelect className="w-40 py-1.5 sm:w-56" label="Second currency" none="None" value={p.secondCurrency} onChange={(secondCurrency) => void setP({ secondCurrency })} />}
        />
      </div>
      <Sheet open={placing} onClose={() => setPlacing(false)} title="Where you live">
        <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
          Same on all your devices. This device’s weather{p.faith !== 'none' ? ' and prayer times' : ''} switch to it too.
        </p>
        <PlacePicker
          autoFocus
          current={locatedHome(p)}
          onPick={async (place) => {
            await setHome(place)
            setPlacing(false)
            toast(`Home set to ${place.name}.`, { tone: 'success' })
          }}
          onManual={async (city, country) => {
            await setHomeByName(city, country)
            setPlacing(false)
            toast(`Home set to ${city.trim()}.`, { tone: 'success' })
          }}
        />
      </Sheet>
    </Card>
  )
}

const MUSIC_CHOICES: { value: MusicApp; label: string }[] = [...MUSIC_SERVICES.map((s) => ({ value: s as MusicApp, label: SERVICE_NAME[s] })), { value: 'none', label: 'No music buttons' }]

export function WhatsInHubCard() {
  const [p, setP] = useProfile()
  const set = (patch: Partial<Profile>) => {
    platform.haptic()
    void setP(patch)
  }
  return (
    <Card title="What’s in Hub" icon={<LayoutList size={16} className="text-accent-500" />}>
      <p className="mb-1 text-sm text-slate-500 dark:text-slate-400">Same on all your devices. Anything turned off is hidden everywhere; nothing is deleted.</p>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {OPTIONAL_SECTIONS.map((s) => (
          <SettingRow
            key={s.route}
            title={s.title}
            desc={s.desc}
            control={<Toggle label={s.title} checked={isSectionOn(p, s.route)} onChange={(on) => set(sectionPatch(s.route, on))} />}
          />
        ))}
        <SettingRow
          title={
            <span className="flex items-center gap-1.5">
              <HeartPulse size={14} className="text-rose-500" /> Whoop
            </span>
          }
          desc="Recovery, sleep and strain from your Whoop band."
          control={<Toggle label="Whoop" checked={p.whoop} onChange={(whoop) => set({ whoop })} />}
        />
        <SettingRow
          title={
            <span className="flex items-center gap-1.5">
              <HeartPulse size={14} className="text-rose-500" /> Apple Health
            </span>
          }
          desc="Steps, sleep and weight from your iPhone, through a Shortcut."
          control={<Toggle label="Apple Health" checked={p.appleHealth} onChange={(appleHealth) => set({ appleHealth })} />}
        />
        <SettingRow
          title="Music app"
          desc="Playlist buttons on the hub open in it."
          control={
            <select className="field w-40 py-1.5 sm:w-48" aria-label="Music app" value={p.music} onChange={(e) => set({ music: e.target.value as MusicApp })}>
              {MUSIC_CHOICES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          }
        />
      </div>
    </Card>
  )
}
