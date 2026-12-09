import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button, IconButton, cx } from '../../components/ui'
import { t } from '../../i18n'
import { haptic } from '../../lib/haptics'

/**
 * A small tip with a way in, for a feature that shows nothing until it's used: an icon,
 * a title, a sentence, an optional button, and × to close it for good.
 */
export function HintCard({
  icon,
  tone,
  title,
  children,
  action,
  onAction,
  onClose,
  className,
}: {
  icon: ReactNode
  /** Background of the icon's square, e.g. 'bg-violet-500' */
  tone: string
  title: string
  children: ReactNode
  /** The button's words, e.g. 'Set a budget' */
  action?: string
  onAction?: () => void
  onClose: () => void
  className?: string
}) {
  return (
    <section className={cx('card animate-enter flex items-start gap-3 p-3.5 md:p-4', className)} aria-label={title}>
      <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white', tone)}>{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-snug font-semibold tracking-tight">{title}</p>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{children}</p>
        {action && onAction && (
          <Button
            size="sm"
            className="mt-2.5"
            onClick={() => {
              haptic()
              onAction()
            }}
          >
            {action}
          </Button>
        )}
      </div>
      <IconButton label={t('Hide this tip')} className="-me-2 -mt-1.5 h-8 w-8 shrink-0" onClick={onClose}>
        <X size={16} />
      </IconButton>
    </section>
  )
}

/** A tip as a small pill, for a row of pills (pinned countdowns): tap it to start, × to hide it. */
export function HintPill({ icon, children, onClick, onClose }: { icon: ReactNode; children: ReactNode; onClick: () => void; onClose: () => void }) {
  return (
    <div className="animate-enter flex">
      <div className="inline-flex max-w-full items-center rounded-full border border-dashed border-slate-300 bg-white/70 text-sm shadow-sm shadow-slate-900/[0.03] dark:border-slate-700 dark:bg-slate-900/70">
        <button
          type="button"
          onClick={() => {
            haptic()
            onClick()
          }}
          className="flex min-w-0 items-center gap-2 py-1.5 ps-3 pe-1.5 text-start font-medium text-slate-600 transition active:scale-95 dark:text-slate-300"
        >
          <span className="shrink-0 text-slate-400 dark:text-slate-500">{icon}</span>
          <span className="truncate">{children}</span>
        </button>
        <button
          type="button"
          aria-label={t('Hide this tip')}
          title={t('Hide this tip')}
          onClick={onClose}
          className="me-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 active:scale-90 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
