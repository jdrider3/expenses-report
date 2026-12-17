import { useLayoutEffect, useRef, useState } from 'react'
import { formatCOP, formatGrouped, toInt } from '../util'
import { useReadOnly } from './readOnly'

interface Props {
  value: number
  onChange: (value: number) => void
  className?: string
  'aria-label': string
  placeholder?: string
  id?: string
}

const countDigits = (s: string) => s.replace(/\D/g, '').length

// Caret position right after the n-th digit of a formatted string.
function caretAfterDigits(s: string, n: number) {
  if (n <= 0) return 0
  let seen = 0
  for (let i = 0; i < s.length; i++) {
    if (/\d/.test(s[i])) seen++
    if (seen === n) return i + 1
  }
  return s.length
}

// A zero is not text anyone wants to delete before typing: while focused it reads empty, and with a
// placeholder (a form field that starts empty) it also reads empty when idle, so the placeholder shows.
const shown = (value: number, focused: boolean, placeholder?: string) =>
  value === 0 && (focused || placeholder) ? '' : focused ? formatGrouped(value) : formatCOP(value)

// Whole-peso amount field. Shows Colombian formatting ("$ 3.573.400") while idle and the digits
// with thousands dots ("3.573.400") while focused, regrouped on every keystroke so there is no
// counting zeros. The caret stays after the same digit it was after before regrouping.
export function MoneyInput({ value, onChange, className, 'aria-label': label, placeholder, id }: Props) {
  const [focused, setFocused] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  const caretDigits = useRef<number | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (caretDigits.current === null || !el) return
    const pos = caretAfterDigits(el.value, caretDigits.current)
    el.setSelectionRange(pos, pos)
    caretDigits.current = null
  })

  if (useReadOnly()) return <span>{formatCOP(value)}</span>
  return (
    <input
      ref={ref}
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      placeholder={placeholder}
      className={className}
      value={shown(value, focused, placeholder)}
      onFocus={(e) => { setFocused(true); e.target.select() }}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        const el = e.target
        const before = el.value.slice(0, el.selectionStart ?? el.value.length)
        caretDigits.current = countDigits(before)
        onChange(toInt(el.value.replace(/\D/g, '')))
      }}
    />
  )
}
