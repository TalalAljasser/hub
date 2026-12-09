import { PenLine } from 'lucide-react'
import { Square } from '../../components/Square'
import { cx } from '../../components/ui'
import { t, tn } from '../../i18n'
import { connectedProviders, displayName, useInbox, useMailStatus } from '../../lib/mail'
import type { SquareProps } from '../types'

/** Email: unread count and the newest unread emails (or the newest ones), plus Write. */
export function MailSquare({ go, size = 'small' }: SquareProps) {
  const { status } = useMailStatus()
  const providers = connectedProviders(status)
  const { items } = useInbox(providers)
  const unread = items.filter((m) => m.unread)
  const show = (unread.length ? unread : items).slice(0, size === 'large' ? 7 : 3)
  return (
    <Square section="mail" go={go} size={size} meta={unread.length ? tn(unread.length, '{n} unread', '{n} unread') : undefined}>
      {providers.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('Connect Gmail or Outlook to see your inbox here.')}</p>
      ) : show.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t('Inbox empty.')}</p>
      ) : (
        <ul className="min-h-0 space-y-1.5 overflow-hidden">
          {show.map((m, i) => (
            <li key={`${m.provider}:${m.id}`} className={cx('min-w-0 leading-tight', i === 2 && size !== 'large' && 'hidden md:block')}>
              <p className={cx('truncate text-[13px]', m.unread ? 'font-semibold' : 'font-medium text-slate-600 dark:text-slate-300')}>{displayName(m.from)}</p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{m.subject || t('(no subject)')}</p>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          go('mail', { compose: '1' })
        }}
        className="mt-auto inline-flex w-fit items-center gap-1 rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-300"
      >
        <PenLine size={12} /> {t('Write')}
      </button>
    </Square>
  )
}
