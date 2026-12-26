import { cx } from '../../components/ui'
import { formatDateFns, isRtl, t } from '../../i18n'
import { asColor } from '../../lib/colors'
import { fromKey } from '../../lib/dates'
import { haptic } from '../../lib/haptics'
import type { Course } from '../../types'
import { STROKE, courseLabel } from './format'
import { formatMinutes, type WeekTotal } from './study'

const W = 320
const H = 150
const LEFT = 30
const TOP = 8
const BOTTOM = 22
const PLOT_H = H - TOP - BOTTOM

/** An x position (of something w wide), mirrored for right to left: weeks run from the right. */
const sx = (x: number, w = 0) => (isRtl ? W - x - w : x)

/** Hours on the axis: a round number of hours above the busiest week. */
function axisMax(minutes: number): number {
  const h = Math.max(1, Math.ceil(minutes / 60))
  const step = h <= 4 ? 1 : h <= 10 ? 2 : h <= 24 ? 5 : 10
  return Math.ceil(h / step) * step * 60
}

/** A bar segment with rounded top corners (the end of the bar). */
function topRounded(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, h, w / 2)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

/**
 * Focus time per week, stacked by course (each in its course colour). Tap a week to see
 * its breakdown underneath.
 */
export function StudyChart({
  weeks,
  courses,
  selected,
  onSelect,
}: {
  weeks: WeekTotal[]
  courses: Map<string, Course>
  selected: number
  onSelect: (i: number) => void
}) {
  const max = axisMax(Math.max(...weeks.map((w) => w.minutes)))
  const slot = (W - LEFT) / weeks.length
  const barW = Math.min(26, slot * 0.62)
  const y = (m: number) => TOP + PLOT_H - (m / max) * PLOT_H
  const ticks = [max / 2, max]
  const colourOf = (id: string | null) => {
    const c = id ? courses.get(id) : undefined
    return c ? STROKE[asColor(c.color)] : 'text-slate-300 dark:text-slate-600'
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="group" aria-label={t('Focus time per week')}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={sx(LEFT)} x2={sx(W)} y1={y(v)} y2={y(v)} className="stroke-slate-100 dark:stroke-slate-800" strokeWidth={1} />
          <text x={sx(LEFT - 6)} y={y(v) + 3.5} textAnchor="end" className="fill-slate-400 text-xs dark:fill-slate-500">
            {t('{h}h', { h: v / 60 })}
          </text>
        </g>
      ))}
      <line x1={sx(LEFT)} x2={sx(W)} y1={y(0)} y2={y(0)} className="stroke-slate-200 dark:stroke-slate-700" strokeWidth={1} />
      {weeks.map((w, i) => {
        const x = sx(LEFT + i * slot + (slot - barW) / 2, barW)
        let acc = 0
        // Biggest course at the bottom; 2px gaps between segments.
        const segs = [...w.byCourse].map((b) => {
          const from = acc
          acc += b.minutes
          return { ...b, from, to: acc }
        })
        const last = i === weeks.length - 1
        const label = last ? t('This week') : formatDateFns(fromKey(w.start), 'd MMM')
        const title = `${last ? t('This week') : t('Week of {date}', { date: label })}: ${formatMinutes(w.minutes)}`
        const pick = () => {
          haptic()
          onSelect(i)
        }
        return (
          <g
            key={w.start}
            role="button"
            tabIndex={0}
            aria-pressed={i === selected}
            aria-label={title}
            onClick={pick}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              pick()
            }}
            className="cursor-pointer outline-none [&:focus-visible>rect:first-of-type]:stroke-accent-500 [&:focus-visible>rect:first-of-type]:[stroke-width:2]"
          >
            <title>{title}</title>
            {/* A tap target taller and wider than the bar. */}
            <rect x={sx(LEFT + i * slot, slot)} y={TOP} width={slot} height={PLOT_H + BOTTOM} fill="transparent" />
            {i === selected && <rect x={sx(LEFT + i * slot + 2, slot - 4)} y={TOP} width={slot - 4} height={PLOT_H} rx={6} className="fill-slate-100/70 dark:fill-slate-800/60" />}
            {segs.map((s, k) => {
              const top = y(s.to)
              const h = Math.max(0, y(s.from) - top - (k > 0 ? 2 : 0))
              if (h <= 0.5) return null
              const isTop = k === segs.length - 1
              return isTop ? (
                <path key={s.courseId ?? 'none'} d={topRounded(x, top, barW, h, 4)} fill="currentColor" className={colourOf(s.courseId)} />
              ) : (
                <rect key={s.courseId ?? 'none'} x={x} y={top + 0} width={barW} height={h} fill="currentColor" className={colourOf(s.courseId)} />
              )
            })}
            {(i % 2 === weeks.length % 2 || last) && (
              <text
                x={sx(LEFT + i * slot + slot / 2)}
                y={H - 6}
                textAnchor="middle"
                className={cx('text-xs', i === selected ? 'fill-slate-700 font-semibold dark:fill-slate-200' : 'fill-slate-400 dark:fill-slate-500')}
              >
                {last ? t('Now') : label}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** Course names with their colours, for the chart (only those in it). */
export function ChartLegend({ ids, courses }: { ids: (string | null)[]; courses: Map<string, Course> }) {
  if (ids.length < 2) return null
  return (
    <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
      {ids.map((id) => {
        const c = id ? courses.get(id) : undefined
        return (
          <li key={id ?? 'none'} className="flex items-center gap-1.5">
            <svg width="8" height="8" aria-hidden className={c ? STROKE[asColor(c.color)] : 'text-slate-300 dark:text-slate-600'}>
              <circle cx="4" cy="4" r="4" fill="currentColor" />
            </svg>
            {courseLabel(c)}
          </li>
        )
      })}
    </ul>
  )
}
