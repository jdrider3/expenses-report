import { useEffect, useRef, useState } from 'react'
import { MoneyInput } from './MoneyInput'
import { CATEGORIES } from './categories'
import { btn, field } from './styles'
import { useBusy } from './useBusy'

export interface EntryValues { name: string; category: string; date: string; amount: number }

interface Props {
  /** Header that says what kind of entry this is, e.g. "Nuevo gasto fijo". */
  title: string
  /** Label of the main text field: "Concepto" or "Fuente". */
  nameLabel: string
  /** Shows the category list (with an "Otra…" escape). */
  withCategory?: boolean
  /** Initial date; omit for entries without a date. */
  date?: string
  onSubmit: (values: EntryValues) => Promise<void>
  onClose: () => void
}

const OTHER = 'Otra…'
const label = 'flex flex-col gap-1 text-sm font-medium text-zinc-600'

// Modal form for adding an expense or income. Mount it when needed and unmount it from onClose.
export function EntryDialog({ title, nameLabel, withCategory = false, date, onSubmit, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState('')
  const [choice, setChoice] = useState('')
  const [custom, setCustom] = useState('')
  const [day, setDay] = useState(date ?? '')
  const [amount, setAmount] = useState(0)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError(`El campo ${nameLabel} es obligatorio.`)
      return
    }
    setError('')
    const category = choice === OTHER ? custom.trim() : choice
    return run(async () => {
      try {
        await onSubmit({ name: trimmed, category, date: day, amount })
        onClose()
      } catch (err) {
        const reason = err instanceof Error && err.message ? `: ${err.message}` : '. Inténtalo de nuevo.'
        setError(`No se pudo guardar${reason}`)
      }
    })
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="entry-title"
      onCancel={(e) => { e.preventDefault(); if (!busy) onClose() }}
      className="m-auto w-[min(92vw,28rem)] rounded-3xl bg-white p-6 text-zinc-900 shadow-xl backdrop:bg-black/40"
    >
      <h2 id="entry-title" className="text-lg font-medium text-primary">{title}</h2>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <label className={label}>
          {nameLabel}
          <input required className={field} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {withCategory && (
          <label className={label}>
            Categoría
            <select className={field} value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">Sin categoría</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              <option value={OTHER}>{OTHER}</option>
            </select>
          </label>
        )}
        {withCategory && choice === OTHER && (
          <label className={label}>
            Otra categoría
            <input required className={field} value={custom} onChange={(e) => setCustom(e.target.value)} />
          </label>
        )}
        {date !== undefined && (
          <label className={label}>
            Fecha
            <input type="date" required className={field} value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
        )}
        <div className={label}>
          <label htmlFor="entry-amount">Monto</label>
          <MoneyInput id="entry-amount" aria-label="Monto" className={`${field} text-right`} value={amount} onChange={setAmount} />
        </div>
        {error && <p role="alert" className="text-sm text-neg">{error}</p>}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className="h-10 rounded-full px-5 font-medium text-primary hover:bg-primary-container" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" disabled={busy} className={btn.filled}>Guardar</button>
        </div>
      </form>
    </dialog>
  )
}
