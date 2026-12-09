import type { ReactNode } from 'react'
import { cx } from '../../components/ui'
import { isRtl, t, tn } from '../../i18n'

/**
 * Small single-series charts (no chart library): a line for things like weight or an
 * estimated max, bars for things like steps. One series, so no legend: the card title
 * names it. Thin marks, a recessive grid, a tooltip per point and tap to select.
 * Time runs from the start side: left to right in English, right to left in Arabic
 * (the value labels move to the right; text anchors follow the text direction).
 */

export interface Point {
  key: string
  value: number | null
}

interface ChartProps {
  data: Point[]
  /** Value for labels and tooltips, e.g. "71.2 kg" */
  format: (n: number) => string
  /** Short x label, e.g. "3 Dec" */
  label: (key: string) => string
  /** Text colour class for the marks, e.g. 'text-sky-500' */
  color: string
  selected: string | null
  onSelect: (key: string | null) => void
  /** Bars start at zero; lines fit the data. */
  zero?: boolean
}

const W = 320
const H = 140
/** Room for the value labels (wider for Arabic's "ألف"). */
const LEFT = isRtl ? 52 : 40
const RIGHT = 8
const TOP = 10
const BOTTOM = 20

/** An x position, mirrored for right to left. */
const sx = (x: number) => (isRtl ? W - x : x)

function nice(step: number): number {
  const p = 10 ** Math.floor(Math.log10(step))
  const f = step / p
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p
}

/** Grid ticks covering the values: three or four round numbers. */
function ticksFor(values: number[], zero: boolean): number[] {
  if (!values.length) return [0, 1]
  let lo = zero ? 0 : Math.min(...values)
  let hi = Math.max(...values)
  if (hi === lo) {
    hi += hi === 0 ? 1 : Math.abs(hi) * 0.05
    lo -= zero ? 0 : Math.abs(lo) * 0.05
  }
  const step = nice((hi - lo) / 3)
  const start = Math.floor(lo / step) * step
  const out: number[] = []
  for (let v = start; v < hi + step * 0.999; v += step) out.push(Math.round(v * 1000) / 1000)
  return out.length >= 2 ? out : [start, start + step]
}

function useScale(data: Point[], zero: boolean) {
  const values = data.map((d) => d.value).filter((v): v is number => v !== null)
  const ticks = ticksFor(values, zero)
  const lo = ticks[0]
  const hi = ticks[ticks.length - 1]
  const plotW = W - LEFT - RIGHT
  const plotH = H - TOP - BOTTOM
  const y = (v: number) => TOP + plotH - ((v - lo) / (hi - lo || 1)) * plotH
  const band = plotW / Math.max(1, data.length)
  const x = (i: number) => LEFT + band * i + band / 2
  return { ticks, y, x, band, plotH }
}

function Frame({ ticks, y, format, children }: { ticks: number[]; y: (v: number) => number; format: (n: number) => string; children: ReactNode }) {
  return (
    <>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={sx(LEFT)} x2={sx(W - RIGHT)} y1={y(v)} y2={y(v)} className="stroke-slate-200 dark:stroke-slate-700/70" strokeWidth={1} />
          <text x={sx(LEFT - 6)} y={y(v) + 4} textAnchor="end" className="fill-slate-400 text-xs dark:fill-slate-500">
            {format(v)}
          </text>
        </g>
      ))}
      {children}
    </>
  )
}

function XLabels({ data, x, label }: { data: Point[]; x: (i: number) => number; label: (k: string) => string }) {
  if (!data.length) return null
  const last = data.length - 1
  const idx = last > 0 ? [0, Math.round(last / 2), last] : [0]
  return (
    <>
      {[...new Set(idx)].map((i) => (
        <text key={i} x={sx(x(i))} y={H - 5} textAnchor={i === 0 && last > 0 ? 'start' : i === last && last > 0 ? 'end' : 'middle'} className="fill-slate-400 text-xs dark:fill-slate-500">
          {label(data[i].key)}
        </text>
      ))}
    </>
  )
}

export function LineChart({ data, format, label, color, selected, onSelect, zero = false }: ChartProps) {
  const { ticks, y, x, band } = useScale(data, zero)
  const pts = data.map((d, i) => ({ ...d, i })).filter((d): d is Point & { i: number; value: number } => d.value !== null)
  const path = pts.map((p, k) => `${k ? 'L' : 'M'}${sx(x(p.i)).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={tn(pts.length, 'Chart of {n} values', 'Chart of {n} values')}>
      <Frame ticks={ticks} y={y} format={format}>
        {pts.length > 1 && <path d={path} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className={color} />}
        {pts.map((p) => {
          const on = selected === p.key
          return (
            <g key={p.key}>
              {on && <line x1={sx(x(p.i))} x2={sx(x(p.i))} y1={TOP} y2={H - BOTTOM} className="stroke-slate-300 dark:stroke-slate-600" strokeWidth={1} />}
              <circle cx={sx(x(p.i))} cy={y(p.value)} r={on ? 5 : 4} fill="currentColor" strokeWidth={2} className={cx(color, 'stroke-white dark:stroke-slate-900')} />
            </g>
          )
        })}
        {data.map((d, i) => (
          <rect
            key={d.key}
            x={sx(x(i)) - band / 2}
            y={0}
            width={band}
            height={H}
            fill="transparent"
            className="cursor-pointer"
            onClick={() => onSelect(selected === d.key || d.value === null ? null : d.key)}
          >
            <title>{`${label(d.key)}: ${d.value === null ? t('nothing logged') : format(d.value)}`}</title>
          </rect>
        ))}
      </Frame>
      <XLabels data={data} x={x} label={label} />
    </svg>
  )
}

export function BarChart({ data, format, label, color, selected, onSelect }: ChartProps) {
  const { ticks, y, x, band } = useScale(data, true)
  const w = Math.max(2, Math.min(18, band - 2))
  const base = y(ticks[0])
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={tn(data.length, 'Chart of {n} days', 'Chart of {n} days')}>
      <Frame ticks={ticks} y={y} format={format}>
        {data.map((d, i) => {
          if (d.value === null || d.value <= 0) return null
          const top = y(d.value)
          const h = base - top
          const r = Math.min(4, w / 2, h)
          const left = sx(x(i)) - w / 2
          const on = selected === d.key
          return (
            <path
              key={d.key}
              d={`M${left},${base} V${top + r} Q${left},${top} ${left + r},${top} H${left + w - r} Q${left + w},${top} ${left + w},${top + r} V${base} Z`}
              fill="currentColor"
              className={cx(color, selected && !on && 'opacity-40')}
            />
          )
        })}
        {data.map((d, i) => (
          <rect
            key={`hit-${d.key}`}
            x={sx(x(i)) - band / 2}
            y={0}
            width={band}
            height={H}
            fill="transparent"
            className="cursor-pointer"
            onClick={() => onSelect(selected === d.key || d.value === null ? null : d.key)}
          >
            <title>{`${label(d.key)}: ${d.value === null ? t('nothing logged') : format(d.value)}`}</title>
          </rect>
        ))}
      </Frame>
      <XLabels data={data} x={x} label={label} />
    </svg>
  )
}
