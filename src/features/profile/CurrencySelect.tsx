import { useMemo } from 'react'
import { cx } from '../../components/ui'
import { currencyName, currencyOptions } from './countries'

/** A currency picker: the one in use and the common ones first. `none` adds a "None" choice. */
export function CurrencySelect({
  value,
  onChange,
  label,
  none,
  className,
}: {
  value: string
  onChange: (code: string) => void
  label: string
  none?: string
  className?: string
}) {
  const options = useMemo(() => currencyOptions(value), [value])
  return (
    <select className={cx('field', className)} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {none !== undefined && <option value="">{none}</option>}
      {options.map((c) => (
        <option key={c} value={c}>
          {c} · {currencyName(c)}
        </option>
      ))}
    </select>
  )
}
