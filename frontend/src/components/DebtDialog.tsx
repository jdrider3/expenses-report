import { useState } from 'react'
import type { DebtInput, RateType } from '../api'
import { ENTITIES } from '../ui/entities'
import { EntityBadge } from '../ui/EntityBadge'
import { Modal, modalCancel, modalLabel } from '../ui/Modal'
import { DaySlider } from '../ui/DaySlider'
import { MoneyInput } from '../ui/MoneyInput'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { errorMessage, monthLabel, toInt } from '../util'

interface Props {
  title: string
  /** The debt being edited; omit to add one. */
  initial?: DebtInput
  onSubmit: (input: DebtInput) => Promise<void>
  onClose: () => void
}

const EMPTY: DebtInput = {
  name: '', entity: '', originalAmount: 0, balance: 0, rate: 0, rateType: 'EA',
  payment: 0, insurance: 0, nextNumber: 1, totalCuotas: 12, dueDay: 1, nextMonth: '',
}

type Amount = 'originalAmount' | 'balance' | 'payment' | 'insurance'
type Count = 'nextNumber' | 'totalCuotas'

// The next payment can be in this month or the next one; a debt being edited also keeps the month it has.
function paymentMonths(current?: string) {
  const now = new Date()
  const options = [0, 1].map((ahead) => {
    const d = new Date(now.getFullYear(), now.getMonth() + ahead, 1)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
  })
  return current && !options.includes(current) ? [current, ...options] : options
}

export function DebtDialog({ title, initial, onSubmit, onClose }: Props) {
  const [values, setValues] = useState<DebtInput>(initial ?? EMPTY)
  // Kept as text so decimals can be typed with a comma or a point.
  const [rate, setRate] = useState(initial ? String(initial.rate).replace('.', ',') : '')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const set = (changes: Partial<DebtInput>) => setValues((v) => ({ ...v, ...changes }))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const parsed = Number(rate.trim().replace(',', '.'))
    if (rate.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
      setError('Escribe la tasa de interés (0 si no tiene).')
      return
    }
    return run(async () => {
      try {
        // Only the editable fields: an edited debt also carries computed ones.
        const input = Object.fromEntries(Object.keys(EMPTY).map((k) => [k, values[k as keyof DebtInput]])) as unknown as DebtInput
        await onSubmit({ ...input, rate: parsed })
        onClose()
      } catch (err) {
        setError(errorMessage(err))
      }
    })
  }

  const money = (key: Amount, label: string) => (
    <div className={modalLabel}>
      <span aria-hidden="true">{label}</span>
      <MoneyInput aria-label={label} className={`${field} text-right`} value={values[key]} onChange={(n) => set({ [key]: n })} />
    </div>
  )
  const count = (key: Count, label: string, min: number, max?: number) => (
    <label className={modalLabel}>
      {label}
      <input type="number" required min={min} max={max} className={`${field} text-right`} value={values[key]} onChange={(e) => set({ [key]: toInt(e.target.value) })} />
    </label>
  )

  return (
    <Modal title={title} onClose={onClose} docked>
      <form onSubmit={submit} className="mt-4 grid max-h-[70vh] grid-cols-1 gap-3 sm:grid-cols-2 overflow-y-auto p-1">
        <label className={modalLabel}>
          Nombre
          <input required maxLength={200} className={field} value={values.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
        {/* A div, not a label around everything: the badge must not join the field's name. */}
        <div className={modalLabel}>
          <label htmlFor="debt-entity">Entidad (opcional)</label>
          <span className="relative flex items-center">
            <input
              id="debt-entity"
              maxLength={200}
              list="debt-entities"
              placeholder="Escribe o elige de la lista"
              className={`${field} w-full ${values.entity.trim() ? 'pl-11' : ''}`}
              value={values.entity}
              onChange={(e) => set({ entity: e.target.value })}
            />
            <span className="pointer-events-none absolute left-2 flex">
              <EntityBadge name={values.entity} />
            </span>
          </span>
          <datalist id="debt-entities">
            {ENTITIES.map((e) => <option key={e.name} value={e.name} />)}
          </datalist>
        </div>
        {money('originalAmount', 'Monto original')}
        {money('balance', 'Saldo actual')}
        <label className={modalLabel}>
          Tasa de interés (%)
          <input required inputMode="decimal" className={`${field} text-right`} value={rate} onChange={(e) => setRate(e.target.value)} />
        </label>
        <label className={modalLabel}>
          Tipo de tasa
          <select className={field} value={values.rateType} onChange={(e) => set({ rateType: e.target.value as RateType })}>
            <option value="EA">Efectiva anual (E.A.)</option>
            <option value="MV">Mensual (M.V.)</option>
          </select>
        </label>
        {money('payment', 'Valor de la cuota')}
        {money('insurance', 'Seguros y otros cargos')}
        <p className="col-span-full text-xs text-zinc-500">
          Los seguros son opcionales y hacen parte de la cuota. Si no los separas, se cuentan como abono a capital y la tabla puede terminar un poco antes.
        </p>
        {count('nextNumber', 'Cuota actual (la próxima a pagar)', 1)}
        {count('totalCuotas', 'Total de cuotas', 1, 600)}
        <DaySlider aria-label="Día de pago" caption="Día de pago" value={values.dueDay} onChange={(dueDay) => set({ dueDay })} />
        <label className={modalLabel}>
          {initial ? 'Próximo pago' : 'Primer pago'}
          <select className={field} value={values.nextMonth || paymentMonths()[0]} onChange={(e) => set({ nextMonth: e.target.value })}>
            {paymentMonths(initial?.nextMonth).map((m) => (
              <option key={m} value={m}>{monthLabel(Number(m.slice(0, 4)), Number(m.slice(5)))}</option>
            ))}
          </select>
        </label>
        <p className="col-span-full text-xs text-zinc-500">
          La cuota aparece como gasto en Gastos fijos y en el Plan Mensual, así que no la agregues a mano.
        </p>
        {error && <p role="alert" className="col-span-full text-sm text-neg">{error}</p>}
        <div className="col-span-full flex justify-end gap-2">
          <button type="button" className={modalCancel} onClick={onClose}>Cancelar</button>
          <button type="submit" disabled={busy} className={btn.filled}>Guardar</button>
        </div>
      </form>
    </Modal>
  )
}
