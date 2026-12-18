import { useId } from 'react'
import type { FundFrequency, FundSettings } from '../api'
import { MoneyInput } from '../ui/MoneyInput'
import { field } from '../ui/styles'

const FREQUENCIES: readonly FundFrequency[] = ['Quincenal', 'Mensual']
const label = 'flex flex-col gap-1 text-xs text-zinc-500'

// Frequency and aportes of the budget for Gastos del día a día (Quincenal: two aportes, Mensual: one).
// Renders its fields as flex items so the parent form controls the layout.
export function FundFields({ value, onChange }: { value: FundSettings; onChange: (next: FundSettings) => void }) {
  const id = useId()
  const set = (patch: Partial<FundSettings>) => onChange({ ...value, ...patch })
  const amount = (n: 1 | 2, text: string) => (
    <div className={label}>
      <label htmlFor={`${id}-${n}`}>{text}</label>
      <MoneyInput
        id={`${id}-${n}`}
        aria-label={text}
        className={`${field} w-40 text-right text-sm text-zinc-900`}
        value={n === 1 ? value.aporte1 : value.aporte2}
        onChange={(v) => set(n === 1 ? { aporte1: v } : { aporte2: v })}
      />
    </div>
  )
  return (
    <>
      <div className={label}>
        <label htmlFor={`${id}-freq`}>Frecuencia</label>
        <select
          id={`${id}-freq`}
          className={`${field} w-36 text-sm text-zinc-900`}
          value={value.frequency}
          onChange={(e) => set({ frequency: e.target.value as FundFrequency })}
        >
          {FREQUENCIES.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </div>
      {value.frequency === 'Mensual' ? (
        amount(1, 'Presupuesto')
      ) : (
        <>
          {amount(1, 'Presupuesto quincena 1')}
          {amount(2, 'Presupuesto quincena 2')}
        </>
      )}
    </>
  )
}
