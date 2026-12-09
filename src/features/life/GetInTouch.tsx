import { Check, HeartHandshake, MessageCircle, Phone } from 'lucide-react'
import type { ReactNode } from 'react'
import { SwipeRow, type SwipeAction } from '../../components/SwipeRow'
import { toast } from '../../components/Toast'
import { cx } from '../../components/ui'
import { APP_NAME } from '../../config'
import { isRtl, t, tn } from '../../i18n'
import { haptic } from '../../lib/haptics'
import { useProfile } from '../../lib/profile'
import type { Person } from '../../types'
import { HintCard } from '../help/Hint'
import { useHint } from '../help/useHelp'
import { avatarTone, initials } from './avatar'
import { cadenceWords, dueWords, getInTouch, sinceWords, telNumber, whatsappNumber, type TouchState } from './nudges'
import { markTalked, setLastContact } from './store'

/**
 * People you want to keep in touch with, most overdue first, with call, WhatsApp and
 * "Talked today". While no one has a "keep in touch" setting yet, a tip about it.
 */
export function GetInTouch({ people, today, onOpen }: { people: Person[]; today: string; onOpen: (p: Person) => void }) {
  const [profile] = useProfile()
  const [tip, closeTip] = useHint('get-in-touch')
  const list = getInTouch(people, today)
  if (!list.length) {
    if (!tip || people.length === 0 || people.some((p) => p.contactEvery)) return null
    return (
      <HintCard icon={<HeartHandshake size={16} strokeWidth={2.25} />} tone="bg-rose-500" title={t('Keep in touch')} onClose={closeTip}>
        {t('Open someone and choose how often you’d like to talk. {app} nudges you when it’s been a while, with call and WhatsApp buttons.', { app: APP_NAME })}
      </HintCard>
    )
  }
  const due = list.filter((s) => s.overdue >= 0).length

  return (
    <section className="card p-2 md:p-3">
      <h3 className="flex items-center justify-between gap-2 px-2 pt-1 pb-1 text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
        <span className="flex items-center gap-1.5">
          <HeartHandshake size={13} /> {t('Get in touch')}
        </span>
        {due > 0 && <span className="rounded-full bg-rose-500 px-1.5 text-xs leading-4 text-white">{tn(due, '{n} due', '{n} due')}</span>}
      </h3>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {list.map((s) => (
          <TouchRow key={s.person.id} state={s} today={today} country={profile.country} onOpen={() => onOpen(s.person)} />
        ))}
      </ul>
      {/* Right to left, the swipe goes the other way (see TouchRow). */}
      <p className="px-2 pt-1 pb-0.5 text-xs text-slate-400 dark:text-slate-500">{t('Swipe right or tap ✓ once you’ve talked.')}</p>
    </section>
  )
}

function TouchRow({ state, today, country, onOpen }: { state: TouchState<Person>; today: string; country: string; onOpen: () => void }) {
  const p = state.person
  const first = p.name.split(' ')[0] || p.name
  const wa = p.phone ? whatsappNumber(p.phone, country) : null
  const talkedToday = state.since === 0

  async function talked() {
    if (talkedToday) return
    haptic('success')
    const before = await markTalked(p.id, today)
    toast(t('Logged a chat with {name}', { name: first }), { tone: 'success', undo: () => setLastContact(p.id, before) })
  }

  const action = (href: string, label: string, icon: ReactNode, tone: string) => (
    <a
      href={href}
      target={href.startsWith('http') ? '_blank' : undefined}
      rel="noreferrer"
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation()
        haptic()
      }}
      className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition', tone)}
    >
      {icon}
    </a>
  )

  // "Talked today" is a swipe towards the end of the line: right, or left in right-to-left languages.
  const talk: SwipeAction | undefined = talkedToday ? undefined : { label: t('Talked today'), icon: <Check size={18} />, tone: 'bg-emerald-500', onAction: () => void talked() }

  return (
    <li>
      <SwipeRow {...(isRtl ? { left: talk } : { right: talk })} className="rounded-xl bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2 px-2 py-2">
          <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-start">
            <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold', avatarTone(p.name))}>{initials(p.name)}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{p.name}</span>
              <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                <span className={cx(state.overdue > 0 ? 'font-medium text-rose-600 dark:text-rose-400' : state.overdue === 0 && !talkedToday ? 'font-medium text-accent-600 dark:text-accent-400' : '')}>
                  {talkedToday ? t('Talked today') : dueWords(state.overdue)}
                </span>
                {' · '}
                {talkedToday ? cadenceWords(p.contactEvery!) : sinceWords(state.since)}
              </span>
            </span>
          </button>
          {p.phone && action(`tel:${telNumber(p.phone)}`, t('Call {name}', { name: first }), <Phone size={16} />, 'bg-sky-50 text-sky-700 hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300')}
          {wa && action(`https://wa.me/${wa}`, t('WhatsApp {name}', { name: first }), <MessageCircle size={16} />, 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300')}
          <button
            type="button"
            onClick={() => void talked()}
            disabled={talkedToday}
            aria-label={t('Talked to {name} today', { name: first })}
            title={t('Talked today')}
            className={cx(
              'flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition',
              talkedToday ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-200 text-slate-400 hover:border-emerald-500 hover:text-emerald-600 dark:border-slate-700',
            )}
          >
            <Check size={16} />
          </button>
        </div>
      </SwipeRow>
    </li>
  )
}
