import { DOCKED } from '../ui/Modal'
import { useEffect, useRef, useState } from 'react'
import { api, type CloseDestination, type MonthDetail } from '../api'
import { formatCOP } from '../util'
import { btn } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { ReportLines } from './ReportLines'
import { useHoldLayout } from '../ui/useIsPhone'

interface Props {
  month: MonthDetail
  onClosed: (closed: MonthDetail) => void
  onCancel: () => void
}

const radio = 'flex items-start gap-2 rounded-2xl border border-zinc-200 p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-container/40'

// Modal that previews the close of a month and asks where the final Saldo goes.
// Closing is blocked while any fixed expense is Pendiente. Mount it when needed.
export function CloseMonthDialog({ month: d, onClosed, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [destination, setDestination] = useState<CloseDestination>('Siguiente')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  useHoldLayout()

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])

  const blockers = d.fixed.filter((f) => f.status === 'Pendiente')
  const pendingIncomes = d.incomes.filter((i) => i.status === 'Pendiente')
  const canSave = d.summary.saldoMes > 0

  const confirm = () => {
    setError('')
    return run(async () => {
      try {
        onClosed(await api.closeMonth(d.month.id, destination))
      } catch (err) {
        setError((err as Error).message)
      }
    })
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="close-title"
      onCancel={(e) => { e.preventDefault(); onCancel() }}
      className={`m-auto w-[min(92vw,34rem)] rounded-3xl bg-white p-6 text-zinc-900 shadow-xl backdrop:bg-black/40 ${DOCKED}`}
    >
      <h2 id="close-title" className="text-lg font-medium text-primary">Cerrar mes</h2>

      {blockers.length > 0 && (
        <div role="alert" className="mt-3 rounded-2xl bg-neg/10 px-4 py-3 text-sm text-neg">
          <p className="font-medium">No se puede cerrar: hay gastos fijos pendientes.</p>
          <ul className="mt-1 list-disc pl-5">
            {blockers.map((f) => <li key={f.id}>{f.concept}</li>)}
          </ul>
        </div>
      )}
      {pendingIncomes.length > 0 && (
        <p className="mt-3 rounded-2xl bg-warn-container px-4 py-3 text-sm text-warn">
          Ingresos pendientes (no impiden cerrar): {pendingIncomes.map((i) => i.source).join(', ')}.
        </p>
      )}

      <div className="mt-4"><ReportLines summary={d.summary} /></div>

      <fieldset className="mt-4 flex flex-col gap-2" disabled={blockers.length > 0}>
        <legend className="mb-1 text-sm font-medium text-zinc-600">¿A dónde va el saldo?</legend>
        <label className={radio}>
          <input
            type="radio" name="destino" className="mt-1 accent-primary"
            checked={destination === 'Siguiente'} onChange={() => setDestination('Siguiente')}
          />
          <span>
            Al saldo del mes siguiente
            <span className="block text-xs text-zinc-500">Empieza el próximo mes como un ingreso &laquo;Saldo del mes anterior&raquo;.</span>
          </span>
        </label>
        <label className={`${radio} ${canSave ? '' : 'opacity-50'}`}>
          <input
            type="radio" name="destino" className="mt-1 accent-primary"
            disabled={!canSave}
            checked={destination === 'Ahorro'} onChange={() => setDestination('Ahorro')}
          />
          <span>
            A Ahorro
            <span className="block text-xs text-zinc-500">
              {canSave ? `Se suman ${formatCOP(d.summary.saldoMes)} al ahorro de este mes.` : 'Solo disponible cuando el saldo es positivo.'}
            </span>
          </span>
        </label>
      </fieldset>

      {error && <p role="alert" className="mt-3 text-sm text-neg">{error}</p>}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="h-10 rounded-full px-5 font-medium text-primary hover:bg-primary-container" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" disabled={busy || blockers.length > 0} className={btn.filled} onClick={confirm}>
          Cerrar mes
        </button>
      </div>
    </dialog>
  )
}
