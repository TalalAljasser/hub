import { BookOpen, Clapperboard, Gamepad2, Mic, Star, Tv } from 'lucide-react'
import { useState } from 'react'
import { cx } from '../../components/ui'
import { t, tn } from '../../i18n'
import type { MediaKind } from '../../types'

const KIND_ICON: Record<MediaKind, typeof Clapperboard> = { movie: Clapperboard, tv: Tv, book: BookOpen, podcast: Mic, game: Gamepad2 }

/** A cover or poster, falling back to an icon and the title when there's none (or offline). */
export function Poster({ src, kind, title, className }: { src?: string; kind: MediaKind; title: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const Icon = KIND_ICON[kind]
  const square = kind === 'podcast'
  return (
    <div className={cx('relative overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800', square ? 'aspect-square' : 'aspect-[2/3]', className)}>
      {src && failed !== src ? (
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(src)} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 p-2 text-center text-slate-400 dark:text-slate-500">
          <Icon size={22} />
          <span className="line-clamp-3 text-xs leading-tight font-medium">{title}</span>
        </div>
      )}
    </div>
  )
}

/** 1-5 stars; tapping the current rating clears it. */
export function Stars({ value, onChange, size = 22 }: { value?: number; onChange?: (v: number | undefined) => void; size?: number }) {
  return (
    <div className="flex gap-0.5" role={onChange ? 'radiogroup' : undefined} aria-label={t('Rating')}>
      {[1, 2, 3, 4, 5].map((n) => {
        const on = !!value && n <= value
        const star = <Star size={size} className={cx(on ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-600')} />
        return onChange ? (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={tn(n, '{n} star', '{n} stars')} onClick={() => onChange(value === n ? undefined : n)} className="rounded p-0.5 transition active:scale-90">
            {star}
          </button>
        ) : (
          <span key={n}>{star}</span>
        )
      })}
    </div>
  )
}
