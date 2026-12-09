import { Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Sheet } from '../../components/ui'
import { APP_NAME } from '../../config'
import { t } from '../../i18n'
import { useProfile } from '../../lib/profile'
import { CHANGELOG, releasesToShow, type Release } from './changelog'

/** The version this device last ran. Kept per device (not synced), so each device shows What's new once. */
const SEEN_KEY = 'hub-seen-version'

function readSeen(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY)
  } catch {
    return null
  }
}

function writeSeen(version: string) {
  try {
    localStorage.setItem(SEEN_KEY, version)
  } catch {
    // Storage is blocked (private browsing): it may show again next time, which is harmless.
  }
}

/**
 * Mount once in App, once it's unlocked. After Hub updates to a new version, shows the
 * highlights once on this device. A brand-new install only notes the version: someone
 * new has just been through setup and doesn't need a list of changes.
 */
export function WhatsNew() {
  const [profile, , loaded] = useProfile()
  const [seen] = useState(readSeen)
  // Decided once, as soon as the profile has loaded: finishing setup later in this
  // session mustn't turn a new install into an "update".
  const [releases, setReleases] = useState<Release[] | null>(null)
  if (loaded && releases === null) setReleases(seen === __APP_VERSION__ ? [] : releasesToShow(seen, __APP_VERSION__, profile.onboarded))
  const [closed, setClosed] = useState(false)

  // Noted straight away, so a reload (or the next update arriving) never shows it twice.
  const decided = releases !== null
  useEffect(() => {
    if (decided && seen !== __APP_VERSION__) writeSeen(__APP_VERSION__)
  }, [decided, seen])

  return <WhatsNewSheet open={!closed && !!releases?.length} onClose={() => setClosed(true)} releases={releases ?? []} />
}

/** The highlights of recent versions, newest first. Also opened from Settings → About. */
export function WhatsNewSheet({ open, onClose, releases = CHANGELOG.slice(0, 3) }: { open: boolean; onClose: () => void; releases?: Release[] }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('What’s new in {app}', { app: APP_NAME })}
      footer={
        <Button variant="primary" className="ms-auto" onClick={onClose}>
          {t('Done')}
        </Button>
      }
    >
      <div className="space-y-6">
        {releases.map((r) => (
          <section key={r.version} aria-label={t('Version {version}', { version: r.version })}>
            <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{t('Version {version}', { version: r.version })}</h3>
            <ul className="mt-2.5 space-y-3">
              {r.highlights.map((h) => (
                <li key={h} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-200">
                  <Sparkles size={16} className="mt-0.5 shrink-0 text-accent-500" aria-hidden />
                  <span>{t(h)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {releases.length === 0 && <p className="text-sm text-slate-500 dark:text-slate-400">{t('Nothing new to show yet.')}</p>}
      </div>
    </Sheet>
  )
}
