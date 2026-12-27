import { useState } from 'react'
import { CATEGORIES } from './categories'

const OTHER = 'Otra…'

interface Props {
  value: string
  onChange: (category: string) => void
  selectClass: string
  inputClass: string
}

export function CategorySelect({ value, onChange, selectClass, inputClass }: Props) {
  const [other, setOther] = useState(false)
  const listed = value === '' || CATEGORIES.includes(value)

  return (
    <>
      <select
        aria-label="Categoría" className={selectClass} value={other ? OTHER : value}
        onChange={(e) => {
          const next = e.target.value
          setOther(next === OTHER)
          onChange(next === OTHER ? '' : next)
        }}
      >
        <option value="">Sin categoría</option>
        {!listed && !other && <option value={value}>{value}</option>}
        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        <option value={OTHER}>{OTHER}</option>
      </select>
      {other && <input required aria-label="Otra categoría" placeholder="Otra categoría" className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} />}
    </>
  )
}
