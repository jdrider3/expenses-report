import { useId } from 'react'
import { modalLabel } from '../../ui/Modal'
import { MoneyInput } from '../../ui/MoneyInput'
import { field } from '../../ui/styles'

export function MoneyField({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const id = useId()
  return (
    <div className={modalLabel}>
      <label htmlFor={id}>Monto</label>
      <MoneyInput id={id} aria-label="Monto" className={`${field} h-12 text-right text-xl text-zinc-900`} value={value} onChange={onChange} />
    </div>
  )
}
