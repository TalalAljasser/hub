import { ChevronRight, Info } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Card, Sheet } from '../../components/ui'
import { SYNC_URL } from '../../db'
import { PUSH_URL } from '../../lib/push'
import { platform } from '../../platform'
import { WhatsNewSheet } from '../help/WhatsNew'

/**
 * Where feedback goes (VITE_SUPPORT_EMAIL at build time). Empty hides the feedback rows.
 * TODO: use SUPPORT_EMAIL from src/config.ts once that file lands.
 */
function supportEmail(): string {
  const address: unknown = import.meta.env.VITE_SUPPORT_EMAIL
  return typeof address === 'string' ? address.trim() : ''
}

function mailto(to: string, subject: string, body: string): string {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/** Version and device, so a problem report says where it happened. Nothing personal. */
function deviceLine(): string {
  const where = platform.installed() ? 'installed app' : 'in the browser'
  return `Hub ${__APP_VERSION__} (${platform.name}, ${platform.device}, ${where})\n${navigator.userAgent}`
}

/** Settings → About: about Hub, what's new, and ways to get in touch. */
export function AboutCard() {
  const [open, setOpen] = useState(false)
  const [news, setNews] = useState(false)
  const support = supportEmail()
  return (
    <Card title="About" icon={<Info size={16} className="text-slate-500" />}>
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={() => {
            platform.haptic()
            setOpen(true)
          }}
          className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
        >
          <span>
            <span className="block text-sm font-medium">About Hub</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">Version {__APP_VERSION__}, privacy and credits</span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-slate-400" />
        </button>
        <AboutRow
          title="What’s new"
          desc="The highlights of recent updates."
          onClick={() => {
            platform.haptic()
            setNews(true)
          }}
        />
        {support && (
          <>
            <AboutRow
              title="Send feedback"
              desc="Ideas, wishes or anything else. It opens an email to us."
              href={mailto(support, 'Hub feedback', `\n\n---\nHub ${__APP_VERSION__}`)}
            />
            <AboutRow
              title="Report a problem"
              desc="Tell us what went wrong. The email includes your Hub version and device."
              href={mailto(support, 'A problem in Hub', `What happened, and what did you expect?\n\n\n---\n${deviceLine()}`)}
            />
          </>
        )}
      </div>
      <AboutSheet open={open} onClose={() => setOpen(false)} />
      <WhatsNewSheet open={news} onClose={() => setNews(false)} />
    </Card>
  )
}

/** One tappable line in the About card: a button, or a link when it has `href`. */
function AboutRow({ title, desc, href, onClick }: { title: string; desc: string; href?: string; onClick?: () => void }) {
  const className =
    '-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-1.5 text-start transition hover:bg-slate-50 dark:hover:bg-slate-800/60'
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-xs text-slate-500 dark:text-slate-400">{desc}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
    </>
  )
  return href ? (
    <a href={href} className={className} onClick={() => platform.haptic()}>
      {body}
    </a>
  ) : (
    <button type="button" className={className} onClick={onClick}>
      {body}
    </button>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">{title}</h3>
      <div className="space-y-1.5 text-sm text-slate-600 dark:text-slate-300">{children}</div>
    </section>
  )
}

const CREDITS: [string, string][] = [
  ['React', 'https://react.dev'],
  ['Dexie and Dexie Cloud', 'https://dexie.org'],
  ['Tailwind CSS', 'https://tailwindcss.com'],
  ['Lucide icons', 'https://lucide.dev'],
  ['adhan (prayer times)', 'https://github.com/batoulapps/adhan-js'],
  ['date-fns', 'https://date-fns.org'],
  ['Chrono (reading dates)', 'https://github.com/wanasit/chrono'],
  ['ical.js', 'https://github.com/kewisch/ical.js'],
  ['Open-Meteo (weather and place search)', 'https://open-meteo.com'],
  ['Vite and vite-plugin-pwa', 'https://vite.dev'],
]

export function AboutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="About Hub">
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-12 w-12 rounded-xl" />
          <div>
            <p className="font-semibold">Hub</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Version {__APP_VERSION__} · {platform.installed() ? 'installed app' : 'in the browser'}
            </p>
          </div>
        </div>

        <Section title="What’s kept where">
          <p>
            <b>On this device:</b> everything. Hub keeps all of it in the browser’s storage, so it opens and works with no internet.
          </p>
          {SYNC_URL && (
            <p>
              <b>Synced:</b> when you sign in under Sync, your tasks, calendar, notes, money, health and the rest go to Dexie Cloud so all your devices match. Only your account can read it.
            </p>
          )}
          <p>
            <b>This device only:</b> the app lock, this device’s location, the colour theme and the hub layout.
          </p>
          {PUSH_URL && (
            <p>
              <b>The Hub server:</b> only for things that need it: reminders, email, AI, Siri, calendar links, Whoop and Apple Pay. It keeps what those need (for example your upcoming reminders and email sign-ins), not copies of your data.
            </p>
          )}
        </Section>

        <Section title="Privacy in plain words">
          <ul className="list-disc space-y-1 pl-5">
            <li>No adverts, no tracking, no analytics. Nothing is sold or shared.</li>
            <li>Weather and place search send only a rounded location or the name you type, to Open-Meteo.</li>
            <li>AI features send what you ask about to Anthropic’s Claude, only when you use them.</li>
            <li>Export a backup or erase everything any time under Data and offline.</li>
          </ul>
          <a className="inline-block font-medium text-accent-700 underline-offset-2 hover:underline dark:text-accent-400" href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noreferrer">
            Read the full privacy policy
          </a>
        </Section>

        <Section title="Made with">
          <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {CREDITS.map(([name, url]) => (
              <li key={name}>
                <a className="text-slate-600 underline-offset-2 hover:underline dark:text-slate-300" href={url} target="_blank" rel="noreferrer">
                  {name}
                </a>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-400">Thanks to everyone who makes these free to use.</p>
        </Section>
      </div>
    </Sheet>
  )
}
