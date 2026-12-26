import { Check, Target as TargetIcon } from 'lucide-react'
import { useState } from 'react'
import { Segmented, cx } from '../../components/ui'
import { LANG, t, tn } from '../../i18n'
import { normalizeDigits } from '../../lib/digits'
import { tx } from '../../i18n/react'
import type { Assessment, Course } from '../../types'
import { fmtGpa, fmtNumber, fmtPct, fmtPoints } from './format'
import {
  coursePoints,
  fullyGraded,
  gpaTarget,
  parseTargets,
  whatDoINeed,
  type GpaScale,
  type NeedRow,
  type Target,
  type TargetSet,
} from './grades'

/** "What do I need?" for one course: the average needed on the rest for each target. */
export function NeedTable({ items, targets }: { items: Assessment[]; targets: Target[] }) {
  if (items.length === 0) {
    return (
      <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
        {t('Add your assessments and their weights to see what you need.')}
      </div>
    )
  }
  const { remaining, rows } = whatDoINeed(items, targets)
  return (
    <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/50">
      <p className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-600 dark:text-slate-300">{t('What do I need?')}</span>
        <span className="text-slate-400 dark:text-slate-500">{remaining > 0 ? t('average on the remaining {pct}%', { pct: fmtNumber(remaining) }) : t('everything’s graded')}</span>
      </p>
      {rows.length === 0 ? (
        <p className="text-slate-500 dark:text-slate-400">{t('Add a target above.')}</p>
      ) : (
        <ul className="space-y-1">
          {rows.map((r) => (
            <li key={r.label} className="flex items-baseline justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-300">
                <b className="font-semibold text-slate-800 dark:text-slate-100">{t(r.label)}</b>
                {!r.label.endsWith('%') && <span className="ms-1 text-xs text-slate-400 dark:text-slate-500">{fmtNumber(r.percent)}%+</span>}
              </span>
              <NeedValue row={r} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function NeedValue({ row }: { row: NeedRow }) {
  switch (row.status) {
    case 'secured':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <Check size={13} strokeWidth={3} /> {t('Secured')}
        </span>
      )
    case 'met':
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <Check size={13} strokeWidth={3} /> {t('Made it')}
        </span>
      )
    case 'missed':
      return <span className="text-xs text-slate-400 dark:text-slate-500">{LANG === 'ar' ? t('Missed (target)') : t('Missed')}</span>
    case 'unreachable':
      return <span className="text-xs text-slate-400 dark:text-slate-500">{t('Out of reach')}</span>
    default:
      return (
        <span className={cx('font-semibold tabular-nums', row.score! > 90 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-800 dark:text-slate-100')}>
          {fmtPct(row.score!)}
        </span>
      )
  }
}

/** Which targets "What do I need?" shows. */
export function TargetChooser({
  set,
  custom,
  onChange,
}: {
  set: TargetSet
  custom: number[]
  onChange: (patch: { targetSet?: TargetSet; customTargets?: number[] }) => void
}) {
  const saved = custom.join(', ')
  const [text, setText] = useState(saved)
  // Settings load after the first render (and sync can change them), so the box follows the saved value.
  const [seen, setSeen] = useState(saved)
  if (seen !== saved) {
    setSeen(saved)
    setText(saved)
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-slate-500 dark:text-slate-400">{t('Targets')}</span>
      <Segmented
        value={set}
        onChange={(v) => onChange({ targetSet: v })}
        options={[
          { value: 'letters', label: t('Letters') },
          { value: 'classes', label: t('UK classes') },
          { value: 'custom', label: t('My own') },
        ]}
      />
      {set === 'custom' && (
        <input
          className="field w-36 py-1"
          value={text}
          aria-label={t('Your target percentages')}
          placeholder="70, 60, 50"
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (text === saved) return
            const list = parseTargets(text)
            setText(list.join(', '))
            onChange({ customTargets: list })
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      )}
    </div>
  )
}

/** "Aim for a GPA of …": the grade needed across the courses still going. */
export function GpaGoal({
  courses,
  itemsOf,
  scale,
  goal,
  onGoal,
}: {
  courses: Course[]
  itemsOf: (c: Course) => Assessment[]
  scale: GpaScale
  goal: number | undefined
  onGoal: (g: number | undefined) => void
}) {
  const saved = goal !== undefined ? String(goal) : ''
  const [text, setText] = useState(saved)
  // Follows the saved goal: it loads after the first render, and changes with the scale.
  const [seen, setSeen] = useState(`${scale}:${saved}`)
  if (seen !== `${scale}:${saved}`) {
    setSeen(`${scale}:${saved}`)
    setText(saved)
  }
  const withCredits = courses.filter((c) => c.credits && c.credits > 0)
  if (!withCredits.length) return null

  const entries = withCredits.map((c) => {
    const items = itemsOf(c)
    const set = typeof c.gradePoints === 'number' && Number.isFinite(c.gradePoints)
    const fixed = set ? c.gradePoints! : fullyGraded(items) ? (coursePoints({}, items, scale)?.points ?? null) : null
    return { course: c, items, credits: c.credits, fixed }
  })
  const result = goal !== undefined ? gpaTarget(entries, goal, scale) : null
  const open = entries.filter((e) => e.fixed === null)

  return (
    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
      <label className="flex flex-wrap items-center gap-2 text-sm">
        <TargetIcon size={15} className="text-indigo-500" />
        <span className="text-slate-600 dark:text-slate-300">{t('Aiming for a GPA of')}</span>
        <input
          className="field w-20 py-1 text-center tabular-nums"
          inputMode="decimal"
          value={text}
          placeholder={fmtPoints(scale === 5 ? 4.5 : 3.5)}
          onChange={(e) => setText(normalizeDigits(e.target.value).replace(/[^\d.,]/g, ''))}
          onBlur={() => {
            // Leaving it untouched must not rewrite the goal (or forget the scale it was typed on).
            if (text === saved) return
            const n = Number(text.replace(',', '.'))
            const ok = text.trim() && Number.isFinite(n) && n > 0 && n <= scale
            setText(ok ? String(n) : '')
            onGoal(ok ? n : undefined)
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
      </label>
      {result && (
        <div className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          {result.status === 'none' && <p>{t('Add some scores to see what it takes.')}</p>}
          {result.status === 'met' && <p className="text-emerald-700 dark:text-emerald-400">{t('Your final grades already add up to it.')}</p>}
          {result.status === 'missed' && <p>{t('Your final grades come to less than that.')}</p>}
          {result.status === 'secured' && (
            <p className="text-emerald-700 dark:text-emerald-400">
              {tn(result.openCourses, 'You’ve got it, whatever you get in your other course.', 'You’ve got it, whatever you get in each of your other {n} courses.')}
            </p>
          )}
          {result.status === 'unreachable' && (
            <p>{t('Out of reach this term: you’d need {points} points on average, above the top grade of {top}.', { points: fmtPoints(result.average!), top: fmtPoints(scale) })}</p>
          )}
          {result.status === 'needed' && result.band && (
            <>
              <p>
                {result.openCourses === 1
                  ? tx('You need about {letter} ({points}) in your other course: an average of {average} points.', {
                      letter: <b>{result.band.letter}</b>,
                      points: fmtPoints(result.band.points),
                      average: fmtGpa(result.average!),
                    })
                  : tx(
                      'You need about {letter} ({points}) in each of your other {n} courses: an average of {average} points.',
                      { letter: <b>{result.band.letter}</b>, points: fmtPoints(result.band.points), average: fmtGpa(result.average!) },
                      { n: result.openCourses },
                    )}
              </p>
              <ul className="mt-1.5 space-y-1">
                {open.map((e) => {
                  const row = whatDoINeed(e.items, [{ label: result.band!.letter, percent: result.band!.min }]).rows[0]
                  return (
                    <li key={e.course.id} className="flex items-baseline justify-between gap-3 text-xs">
                      <span className="truncate">{e.course.name}</span>
                      <span className="shrink-0 font-medium tabular-nums">
                        {row.status === 'needed'
                          ? t('{pct} on the rest', { pct: fmtPct(row.score!) })
                          : row.status === 'secured'
                            ? t('already there')
                            : row.status === 'unreachable'
                              ? t('{letter} is out of reach', { letter: result.band!.letter })
                              : '—'}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  )
}
