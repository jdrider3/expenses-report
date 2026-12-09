import { useState } from 'react'
import { formatCOP, toInt } from '../util'
import { useReadOnly } from './readOnly'

interface Props {
  value: number
  onChange: (value: number) => void
  className?: string
  'aria-label': string
  placeholder?: string
  id?: string
}

// Whole-peso amount field. Shows Colombian formatting ("$ 3.573.400") while idle and the raw
// digits while focused, so the caret never jumps while typing.
export function MoneyInput({ value, onChange, className, 'aria-label': label, placeholder, id }: Props) {
  const [focused, setFocused] = useState(false)
  if (useReadOnly()) return <span>{formatCOP(value)}</span>
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      aria-label={label}
      placeholder={placeholder}
      className={className}
      value={focused ? String(value) : formatCOP(value)}
      onFocus={(e) => { setFocused(true); e.target.select() }}
      onBlur={() => setFocused(false)}
      onChange={(e) => onChange(toInt(e.target.value.replace(/\D/g, '')))}
    />
  )
}
