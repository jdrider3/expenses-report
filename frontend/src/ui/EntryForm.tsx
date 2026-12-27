import { useState } from 'react'
import { DaySlider } from './DaySlider'
import { MoneyInput } from './MoneyInput'
import { CategorySelect } from './CategorySelect'
import { btn, field } from './styles'
import { useBusy } from './useBusy'

export interface EntryValues { name: string; category: string; date: string; amount: number; dueDay?: number }

export interface EntryFormProps {
  /** Label of the main text field: "Concepto" or "Fuente". */
  nameLabel: string
  /** Shows the category list (with an "Otra…" escape). */
  withCategory?: boolean
  /** Asks for the day of the month it is due (1-31), for recurring plantillas. */
  withDueDay?: boolean
  /** Initial date; omit for entries without a date. */
  date?: string
  submitLabel?: string
  /** Empty the fields after saving, to add another one (the first-run guide does). */
  clearOnSave?: boolean
  onSubmit: (values: EntryValues) => Promise<void>
  /** Called after a successful save. */
  onSaved?: () => void
  /** Adds a Cancelar button. */
  onCancel?: () => void
}

const label = 'flex flex-col gap-1 text-sm font-medium text-zinc-600'

// The fields of an expense or income entry, with their save button. Used by the add dialog and the first-run guide.
export function EntryForm({ nameLabel, withCategory = false, withDueDay = false, date, submitLabel = 'Guardar', clearOnSave = false, onSubmit, onSaved, onCancel }: EntryFormProps) {
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [formKey, setFormKey] = useState(0)
  const [day, setDay] = useState(date ?? '')
  const [dueDay, setDueDay] = useState(1)
  const [amount, setAmount] = useState(0)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault()
    setError('')
    return run(async () => {
      try {
        await onSubmit({ name, category: category.trim(), date: day, amount, ...(withDueDay && { dueDay }) })
        if (clearOnSave) {
          setName(''); setCategory(''); setFormKey((k) => k + 1); setDueDay(1); setAmount(0)
        }
        onSaved?.()
      } catch {
        setError('No se pudo guardar. Inténtalo de nuevo.')
      }
    })
  }

  return (
    <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
      <label className={label}>
        {nameLabel}
        <input required className={field} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {withCategory && (
        <div className={label}>
          <span aria-hidden="true">Categoría</span>
          <CategorySelect key={formKey} value={category} onChange={setCategory} selectClass={field} inputClass={field} />
        </div>
      )}
      {date !== undefined && (
        <label className={label}>
          Fecha
          <input type="date" required className={field} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
      )}
      {withDueDay && <DaySlider aria-label="Día" caption="Día del mes" value={dueDay} onChange={setDueDay} />}
      <div className={label}>
        <span aria-hidden="true">Monto</span>
        <MoneyInput aria-label="Monto" placeholder="$ 0" className={`${field} text-right`} value={amount} onChange={setAmount} />
      </div>
      {error && <p role="alert" className="text-sm text-neg">{error}</p>}
      <div className="mt-2 flex justify-end gap-2">
        {onCancel && (
          <button type="button" className="h-10 rounded-full px-5 font-medium text-primary hover:bg-primary-container" onClick={onCancel}>
            Cancelar
          </button>
        )}
        <button type="submit" disabled={busy} className={btn.filled}>{submitLabel}</button>
      </div>
    </form>
  )
}
