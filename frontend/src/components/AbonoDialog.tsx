import { useState } from 'react'
import type { AbonoStrategy } from '../api'
import { Modal, modalCancel, modalLabel } from '../ui/Modal'
import { MoneyInput } from '../ui/MoneyInput'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { errorMessage, today } from '../util'

interface Props {
  onSubmit: (amount: number, date: string, strategy: AbonoStrategy) => Promise<void>
  onClose: () => void
}

export function AbonoDialog({ onSubmit, onClose }: Props) {
  const [amount, setAmount] = useState(0)
  const [date, setDate] = useState(today())
  const [strategy, setStrategy] = useState<AbonoStrategy>('plazo')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (amount <= 0) {
      setError('Escribe el valor del abono.')
      return
    }
    return run(async () => {
      try {
        await onSubmit(amount, date, strategy)
        onClose()
      } catch (err) {
        setError(errorMessage(err))
      }
    })
  }

  return (
    <Modal title="Abono extraordinario" onClose={onClose} docked>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <div className={modalLabel}>
          <span aria-hidden="true">Valor del abono</span>
          <MoneyInput aria-label="Valor del abono" className={`${field} text-right`} value={amount} onChange={setAmount} />
        </div>
        <label className={modalLabel}>
          Fecha
          <input type="date" required className={field} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className={modalLabel}>
          Qué reducir
          <select className={field} value={strategy} onChange={(e) => setStrategy(e.target.value as AbonoStrategy)}>
            <option value="plazo">Plazo (misma cuota, menos cuotas)</option>
            <option value="cuota">Cuota (mismo plazo, cuota más baja)</option>
          </select>
        </label>
        {error && <p role="alert" className="text-sm text-neg">{error}</p>}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className={modalCancel} onClick={onClose}>Cancelar</button>
          <button type="submit" disabled={busy} className={btn.filled}>Guardar</button>
        </div>
      </form>
    </Modal>
  )
}
