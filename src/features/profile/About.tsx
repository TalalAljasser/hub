import { ChevronRight, Info } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Card, Sheet } from '../../components/ui'
import { APP_NAME, PRIVACY_URL, SERVER_URL, SUPPORT_EMAIL, SUPPORT_URL, TERMS_URL } from '../../config'
import { SYNC_URL } from '../../db'
import { msg, t } from '../../i18n'
import { tx } from '../../i18n/react'
import { platform } from '../../platform'
import { WhatsNewSheet } from '../help/WhatsNew'

function mailto(to: string, subject: string, body: string): string {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/** Version and device, so a problem report says where it happened. Nothing personal. Left in English, for whoever reads the report. */
function deviceLine(): string {
  const where = platform.installed() ? 'installed app' : 'in the browser'
  return `${APP_NAME} ${__APP_VERSION__} (${platform.name}, ${platform.device}, ${where})\n${navigator.userAgent}`
}

/** Settings → About: about the app, what's new, help, and ways to get in touch. */
export function AboutCard() {
  const [open, setOpen] = useState(false)
  const [news, setNews] = useState(false)
  const support = SUPPORT_EMAIL
  return (
    <Card title={t('About')} icon={<Info size={16} className="text-slate-500" />}>
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={() => {
            platform.haptic()
            setOpen(true)
          }}
          className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-start transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
        >
          <span>
            <span className="block text-sm font-medium">{t('About {app}', { app: APP_NAME })}</span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">{t('Version {version}, privacy, help and credits', { version: __APP_VERSION__ })}</span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-slate-400 rtl:-scale-x-100" />
        </button>
        <AboutRow
          title={t('What’s new')}
          desc={t('The highlights of recent updates.')}
          onClick={() => {
            platform.haptic()
            setNews(true)
          }}
        />
        {support && (
          <>
            <AboutRow
              title={t('Send feedback')}
              desc={t('Ideas, wishes or anything else. It opens an email to us.')}
              href={mailto(support, t('{app} feedback', { app: APP_NAME }), `\n\n---\n${APP_NAME} ${__APP_VERSION__}`)}
            />
            <AboutRow
              title={t('Report a problem')}
              desc={t('Tell us what went wrong. The email includes your {app} version and device.', { app: APP_NAME })}
              href={mailto(support, t('A problem in {app}', { app: APP_NAME }), `${t('What happened, and what did you expect?')}\n\n\n---\n${deviceLine()}`)}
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

const LINK = 'inline-block font-medium text-accent-700 underline-offset-2 hover:underline dark:text-accent-400'

/** The libraries Hub is built with. Names with words in them are msg() text. */
const CREDITS: [string, string][] = [
  ['React', 'https://react.dev'],
  [msg('Dexie and Dexie Cloud'), 'https://dexie.org'],
  ['Tailwind CSS', 'https://tailwindcss.com'],
  [msg('adhan (prayer times)'), 'https://github.com/batoulapps/adhan-js'],
  ['date-fns', 'https://date-fns.org'],
  [msg('Chrono (reading dates)'), 'https://github.com/wanasit/chrono'],
  ['ical.js', 'https://github.com/kewisch/ical.js'],
  [msg('Vite and vite-plugin-pwa'), 'https://vite.dev'],
]

/**
 * Every outside source of data or service Hub uses (docs/THIRD-PARTY.md). `what` is msg()
 * text; `credit` is the wording the source asks for, shown as it is in every language.
 */
const SOURCES: { name: string; url: string; what: string; credit?: string }[] = [
  { name: 'Open-Meteo', url: 'https://open-meteo.com', what: msg('Weather, rain alerts and place search'), credit: 'Weather data by Open-Meteo.com (CC BY 4.0)' },
  { name: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright', what: msg('Nearby mosques, found through the Overpass API'), credit: '© OpenStreetMap contributors (ODbL)' },
  { name: 'Transport for London', url: 'https://tfl.gov.uk/info-for/open-data-users/', what: msg('Live travel in London'), credit: 'Powered by TfL Open Data' },
  { name: 'AlQuran Cloud', url: 'https://alquran.cloud', what: msg('Quran text, translations and recitations') },
  { name: 'ExchangeRate-API', url: 'https://www.exchangerate-api.com', what: msg('Exchange rates for your second currency'), credit: 'Rates By Exchange Rate API' },
  { name: 'gold-api.com', url: 'https://gold-api.com', what: msg('Gold and silver prices for zakat') },
  { name: 'TVmaze', url: 'https://www.tvmaze.com', what: msg('TV show details and posters (CC BY-SA)') },
  { name: 'Wikipedia', url: 'https://www.wikipedia.org', what: msg('Film posters and summaries (CC BY-SA)') },
  { name: 'Open Library', url: 'https://openlibrary.org', what: msg('Book covers') },
  { name: 'iTunes Search', url: 'https://performance-partners.apple.com/search-api', what: msg('Podcast and album artwork') },
  { name: 'GitHub', url: 'https://github.com', what: msg('Activity for the repositories you link') },
  { name: 'Anthropic', url: 'https://www.anthropic.com', what: msg('Claude, for the AI features, only when you use them') },
  { name: 'Dexie Cloud', url: 'https://dexie.org/cloud/', what: msg('Sync between your devices') },
  { name: 'Cloudflare', url: 'https://www.cloudflare.com', what: msg('Runs the server for reminders, email and AI') },
  { name: 'Google', url: 'https://www.google.com', what: msg('Gmail and Google Calendar, when you connect them') },
  { name: 'Microsoft', url: 'https://www.microsoft.com', what: msg('Outlook email, when you connect it') },
  { name: 'Whoop', url: 'https://www.whoop.com', what: msg('Recovery, sleep and strain, when you connect it') },
  { name: 'Enable Banking', url: 'https://enablebanking.com', what: msg('Bank import, when you link a bank') },
  { name: 'Lucide', url: 'https://lucide.dev', what: msg('Icons (ISC licence)') },
]

export function AboutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={t('About {app}', { app: APP_NAME })}>
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="h-12 w-12 shrink-0 rounded-xl" />
          <div>
            <p className="font-semibold">{APP_NAME}</p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t('Version {version} · {where}', { version: __APP_VERSION__, where: platform.installed() ? t('installed app') : t('in the browser') })}
            </p>
          </div>
        </div>

        <Section title={t('What’s kept where')}>
          <p>{tx('{label} everything. It’s all kept in the app’s own storage, so it opens and works with no internet.', { label: <b>{t('On this device:')}</b> })}</p>
          {SYNC_URL && (
            <p>
              {tx('{label} when you sign in under Sync, your tasks, calendar, notes, money, health, where you live and the rest go to Dexie Cloud so all your devices match. Only your account can read it.', {
                label: <b>{t('Synced:')}</b>,
              })}
            </p>
          )}
          <p>{tx('{label} the app lock, the prayer calculation method, the colour theme and the hub layout.', { label: <b>{t('This device only:')}</b> })}</p>
          {SERVER_URL && (
            <p>
              {tx('{label} only for things that need it: reminders, email, AI, Siri, calendar links, Whoop and Apple Pay. It keeps what those need (for example your upcoming reminders and email sign-ins), not copies of your data.', {
                label: <b>{t('The server:')}</b>,
              })}
            </p>
          )}
        </Section>

        <Section title={t('Privacy in plain words')}>
          <ul className="list-disc space-y-1 ps-5">
            <li>{t('No adverts, no tracking, no analytics. Nothing is sold or shared.')}</li>
            <li>{t('Weather and place search send only a rounded location or the name you type, to Open-Meteo.')}</li>
            <li>{t('AI features send what you ask about to Anthropic’s Claude, only when you use them.')}</li>
            <li>{t('Export a backup or erase everything any time under Data and offline.')}</li>
          </ul>
          <ul className="space-y-1">
            <li>
              <a className={LINK} href={PRIVACY_URL} target="_blank" rel="noreferrer">
                {t('Read the full privacy policy')}
              </a>
            </li>
            <li>
              <a className={LINK} href={TERMS_URL} target="_blank" rel="noreferrer">
                {t('Read the terms of use')}
              </a>
            </li>
          </ul>
        </Section>

        <Section title={t('Help')}>
          <ul className="space-y-1">
            <li>
              <a className={LINK} href={SUPPORT_URL} target="_blank" rel="noreferrer">
                {t('Get help and answers to common questions')}
              </a>
            </li>
            {SUPPORT_EMAIL && (
              <li>
                <a className={LINK} href={`mailto:${SUPPORT_EMAIL}`}>
                  {t('Email {address}', { address: SUPPORT_EMAIL })}
                </a>
              </li>
            )}
          </ul>
        </Section>

        <Section title={t('Credits')}>
          <ul className="space-y-2">
            {SOURCES.map((s) => (
              <li key={s.name}>
                <a className={LINK} href={s.url} target="_blank" rel="noreferrer">
                  {s.name}
                </a>
                <span className="block text-xs text-slate-500 dark:text-slate-400">{t(s.what)}</span>
                {s.credit && (
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    <bdi lang="en">{s.credit}</bdi>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>

        <Section title={t('Made with')}>
          <ul className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
            {CREDITS.map(([name, url]) => (
              <li key={name}>
                <a className="text-slate-600 underline-offset-2 hover:underline dark:text-slate-300" href={url} target="_blank" rel="noreferrer">
                  {t(name)}
                </a>
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-400">{t('Thanks to everyone who makes these free to use.')}</p>
        </Section>
      </div>
    </Sheet>
  )
}
