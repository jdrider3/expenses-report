import { useState } from 'react'
import type { DebtDetail, DebtEntry, DebtRow } from '../../api'
import { EntityBadge } from '../../ui/EntityBadge'
import { ProgressBar } from '../../ui/ProgressBar'
import { useReadOnly } from '../../ui/readOnly'
import { Sheet } from '../../ui/Sheet'
import { useBusy } from '../../ui/useBusy'
import { useConfirm } from '../../ui/useConfirm'
import { errorMessage, formatCOP, formatShortDate } from '../../util'
import { UndoBar } from './UndoBar'

export const CUOTAS_SHOWN = 6

const primary = 'min-h-12 w-full rounded-full bg-primary px-5 font-medium text-white disabled:opacity-50'
const secondary = 'min-h-12 w-full rounded-full border border-primary px-5 font-medium text-primary disabled:opacity-50'

export const entryName = (e: DebtEntry) =>
  e.kind === 'cuota' ? `Cuota ${e.number}` : `Abono extraordinario (reduce ${e.strategy})`

function Figures({ items }: { items: [string, string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-3 gap-y-2">
      {items.map(([name, value]) => (
        <div key={name}>
          <dt className="text-xs text-zinc-500">{name}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

const breakdown = (r: DebtRow): [string, string][] => [
  ['Interés', formatCOP(r.interest)],
  ['Capital', formatCOP(r.principal)],
  ['Seguros', formatCOP(r.insurance)],
  ['Saldo después', formatCOP(r.balance)],
]

function Cuotas({ schedule }: { schedule: DebtRow[] }) {
  const [open, setOpen] = useState(0)
  const [all, setAll] = useState(false)
  const rest = schedule.length - CUOTAS_SHOWN
  return (
    <section aria-label="Tabla de amortización" className="space-y-2">
      <h2 className="px-1 font-medium text-primary">Próximas cuotas</h2>
      <ul className="space-y-2">
        {(all ? schedule : schedule.slice(0, CUOTAS_SHOWN)).map((r) => (
          <li key={r.number} className="rounded-2xl bg-white">
            <button type="button" aria-expanded={open === r.number} onClick={() => setOpen(open === r.number ? 0 : r.number)}
              className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left">
              <span>Cuota {r.number} · {formatShortDate(r.date)}</span>
              <span className="font-medium whitespace-nowrap">
                {formatCOP(r.payment)} <span aria-hidden="true" className="text-primary">{open === r.number ? '▴' : '▾'}</span>
              </span>
            </button>
            {open === r.number && <div className="px-4 pb-3"><Figures items={breakdown(r)} /></div>}
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <button type="button" className="min-h-11 w-full font-medium text-primary" onClick={() => setAll(!all)}>
          {all ? 'Ver menos' : `Ver las ${rest} restantes`}
        </button>
      )}
    </section>
  )
}

interface Props {
  detail: DebtDetail
  error: string
  /** Both fail by throwing, so whoever asked can say why. */
  onPay: (number: number) => Promise<void>
  onUndo: () => Promise<void>
  onEdit: () => void
  onAbono: () => void
  onDelete: () => void
}

// A debt on a phone: what is left, a payment that is confirmed before it is recorded, and one line per cuota.
export function PhoneDebt({ detail, error, onPay, onUndo, onEdit, onAbono, onDelete }: Props) {
  const { debt, schedule, history, canUndo } = detail
  const readOnly = useReadOnly()
  const [paying, setPaying] = useState(false)
  const [paid, setPaid] = useState<number | null>(null)
  const [payError, setPayError] = useState('')
  const [undoError, setUndoError] = useState('')
  const [busy, run] = useBusy()
  const { ask, dialog } = useConfirm()
  const next = schedule.find((r) => r.number === debt.nextNumber)
  const amount = next?.payment ?? debt.nextPayment
  const paidIsLast = history[0]?.kind === 'cuota' && history[0].number === paid

  const confirm = () => {
    setPayError('')
    const number = debt.nextNumber
    return run(async () => {
      try {
        await onPay(number)
        setPaying(false)
        setPaid(number)
      } catch (e) {
        setPayError(errorMessage(e))
      }
    })
  }

  const undo = () => {
    setPaid(null)
    setUndoError('')
    return run(async () => {
      try {
        await onUndo()
      } catch (e) {
        setUndoError(errorMessage(e))
      }
    })
  }

  const askUndo = async () => {
    const message = `¿Deshacer ${entryName(history[0])} por ${formatCOP(history[0].amount)}?`
    if (await ask(message, { title: 'Deshacer el último movimiento', confirmLabel: 'Deshacer' })) await undo()
  }

  return (
    <main className="space-y-3 p-3 pb-24">
      <div>
        <h1 className="text-xl font-medium">{debt.name}</h1>
        {debt.entity && (
          <p className="mt-1 flex items-center gap-2 text-zinc-500">
            <EntityBadge name={debt.entity} />
            {debt.entity}
          </p>
        )}
      </div>
      {(error || undoError) && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error || undoError}</p>}

      <section aria-label="Resumen" className="space-y-3 rounded-3xl bg-white p-4">
        <div>
          <p className="text-xs text-zinc-500">Saldo actual</p>
          <p className="text-3xl font-medium">{formatCOP(debt.balance)}</p>
        </div>
        <ProgressBar original={debt.originalAmount} balance={debt.balance} label={`Avance de ${debt.name}`} />
        <Figures items={[
          ['Monto original', formatCOP(debt.originalAmount)],
          ['Tasa', `${String(debt.rate).replace('.', ',')} % ${debt.rateType === 'EA' ? 'E.A.' : 'M.V.'}`],
          ['Cuota', formatCOP(debt.payment)],
          ...(debt.paid ? [] : [
            ['Cuota actual', `${debt.nextNumber} de ${debt.totalCuotas}`],
            ['Termina', formatShortDate(debt.endDate)],
          ] as [string, string][]),
        ]} />
        {debt.mismatch && (
          <p className="rounded-2xl bg-warn/10 px-4 py-2 text-sm text-warn">
            Con este saldo, tasa y cuota la deuda termina en la cuota {debt.lastNumber}, no en la {debt.totalCuotas}. Revisa los datos o los seguros.
          </p>
        )}
        {debt.paid && <p className="font-medium text-ok">Deuda pagada</p>}
        {!debt.paid && !readOnly && (
          <>
            <button type="button" className={primary} onClick={() => { setPaid(null); setPayError(''); setPaying(true) }}>Registrar pago</button>
            <button type="button" className={secondary} onClick={onAbono}>Abono extraordinario</button>
          </>
        )}
      </section>

      {schedule.length > 0 && <Cuotas schedule={schedule} />}

      {history.length > 0 && (
        <section aria-label="Historial" className="space-y-2">
          <h2 className="px-1 font-medium text-primary">Historial</h2>
          <ul className="space-y-2">
            {history.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3">
                <span className="min-w-0">
                  <span className="block font-medium">{entryName(e)}</span>
                  <span className="block text-xs text-zinc-500">{formatShortDate(e.date)}</span>
                </span>
                <span className="font-medium whitespace-nowrap">{formatCOP(e.amount)}</span>
              </li>
            ))}
          </ul>
          {canUndo && !readOnly && <button type="button" disabled={busy} className={secondary} onClick={askUndo}>Deshacer último</button>}
        </section>
      )}

      {!readOnly && (
        <div className="space-y-2 pt-2">
          <button type="button" className={secondary} onClick={onEdit}>Editar deuda</button>
          <button type="button" className="min-h-12 w-full font-medium text-neg" onClick={onDelete}>Eliminar deuda</button>
        </div>
      )}

      {paying && (
        <Sheet title="Registrar pago" onClose={() => setPaying(false)}>
          <div className="space-y-3">
            <p>
              {debt.name} · cuota {debt.nextNumber} de {debt.totalCuotas}
              {next && ` · ${formatShortDate(next.date)}`}
            </p>
            {next && <div className="rounded-2xl bg-zinc-100 p-3"><Figures items={breakdown(next)} /></div>}
            {payError && <p role="alert" className="text-sm text-neg">Error: {payError}</p>}
            <button type="button" disabled={busy} className="min-h-12 w-full rounded-full bg-ok px-5 font-medium text-white disabled:opacity-50" onClick={confirm}>
              Confirmar pago · {formatCOP(amount)}
            </button>
          </div>
        </Sheet>
      )}
      {paid !== null && paidIsLast && canUndo && <UndoBar key={paid} message={`Cuota ${paid} registrada`} onUndo={undo} onExpire={() => setPaid(null)} />}
      {dialog}
    </main>
  )
}
