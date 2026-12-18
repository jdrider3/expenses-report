import { useState } from 'react'
import { api, type FixedExpense, type Income, type VariableExpense } from '../../api'
import { MoneyInput } from '../../ui/MoneyInput'
import { Sheet } from '../../ui/Sheet'
import { field } from '../../ui/styles'
import { useBusy } from '../../ui/useBusy'
import { useConfirm } from '../../ui/useConfirm'
import { errorMessage, formatCOP, formatShortDate, formatSigned } from '../../util'
import { StatusChip } from './StatusChip'

export type Entry =
  | { kind: 'fixed'; e: FixedExpense }
  | { kind: 'income'; e: Income }
  | { kind: 'variable'; e: VariableExpense; available: number }

// What a change of status did, with the way to take it back.
export interface Change { message: string; undo: () => Promise<unknown> }

export const entryName = (entry: Entry) => (entry.kind === 'income' ? entry.e.source : entry.e.concept)
const dateOf = (entry: Entry) => (entry.kind === 'fixed' ? entry.e.dueDate : entry.kind === 'variable' ? entry.e.date : undefined)

const big = 'min-h-12 w-full rounded-full px-5 font-medium disabled:opacity-50'
const label = 'flex flex-col gap-1 text-sm font-medium text-zinc-600'

interface Props {
  entry: Entry
  /** A closed month or a view-only board: the entry is only shown. */
  locked: boolean
  onClose: () => void
  /** After something was saved or deleted; change is set when a status changed. */
  onSaved: (change?: Change) => Promise<unknown>
}

// One entry of the month: its status, changed only through a button that says what it will do, and its amount and date.
export function EntrySheet({ entry, locked, onClose, onSaved }: Props) {
  const [amountEdit, setAmount] = useState<number | null>(null)
  const [dateEdit, setDate] = useState<string | null>(null)
  const amount = amountEdit ?? entry.e.amount
  const date = dateEdit ?? dateOf(entry) ?? ''
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const { ask, dialog } = useConfirm()
  const name = entryName(entry)
  const hasDate = dateOf(entry) !== undefined
  const done = entry.kind === 'fixed' ? 'Pagado' : 'Recibido'
  const dirty = amount !== entry.e.amount || date !== (dateOf(entry) ?? '')

  const attempt = (work: () => Promise<unknown>, change?: Change) => {
    setError('')
    return run(async () => {
      try {
        await work()
        await onSaved(change)
        onClose()
      } catch (err) {
        setError(errorMessage(err))
      }
    })
  }

  const save = (status?: FixedExpense['status'] | Income['status']) => {
    if (entry.kind === 'fixed') return api.saveFixed({ ...entry.e, amount, dueDate: date, status: (status ?? entry.e.status) as FixedExpense['status'] })
    if (entry.kind === 'income') return api.saveIncome({ ...entry.e, amount, status: (status ?? entry.e.status) as Income['status'] })
    return api.saveVariable({ ...entry.e, amount, date })
  }

  const mark = (status: FixedExpense['status'] | Income['status']) =>
    attempt(() => save(status), {
      message: `${name}: ${status}`,
      undo: async () => {
        if (entry.kind === 'fixed') await api.saveFixed(entry.e)
        else if (entry.kind === 'income') await api.saveIncome(entry.e)
      },
    })

  const remove = async () => {
    if (!(await ask(`¿Eliminar ${name}?`))) return
    return attempt(() => (entry.kind === 'fixed' ? api.deleteFixed(entry.e.id)
      : entry.kind === 'income' ? api.deleteIncome(entry.e.id) : api.deleteVariable(entry.e.id)))
  }

  return (
    <>
      <Sheet title={name} onClose={onClose}>
        <div className="flex flex-col gap-3">
          {entry.kind !== 'income' && <p className="text-zinc-500">{entry.e.category || 'Sin categoría'}</p>}
          {entry.kind !== 'variable' && (
            <div className="flex flex-col gap-2 rounded-2xl bg-zinc-100 p-3">
              <p className="flex items-center justify-between gap-3">
                Estado actual <StatusChip status={entry.e.status} />
              </p>
              {!locked && (entry.e.status === 'Pendiente' ? (
                <>
                  <button type="button" disabled={busy} className={`${big} bg-ok text-white`} onClick={() => mark(done)}>
                    Marcar como {done.toLowerCase()} · {formatCOP(amount)}
                  </button>
                  <button type="button" disabled={busy} className={`${big} text-muted`} onClick={() => mark('N/A')}>No aplica este mes</button>
                </>
              ) : (
                <button type="button" disabled={busy} className={`${big} border border-primary bg-white text-primary`} onClick={() => mark('Pendiente')}>
                  Volver a pendiente
                </button>
              ))}
            </div>
          )}
          {entry.kind === 'variable' && (
            <p className="flex justify-between gap-3 rounded-2xl bg-zinc-100 p-3">
              <span>Disponible después de este gasto</span>
              <strong>{formatSigned(entry.available)}</strong>
            </p>
          )}
          {locked ? (
            <dl className="grid grid-cols-[1fr_auto] gap-y-1">
              <dt className="text-zinc-600">Monto</dt>
              <dd className="text-right font-medium">{formatCOP(entry.e.amount)}</dd>
              {hasDate && (
                <>
                  <dt className="text-zinc-600">Fecha</dt>
                  <dd className="text-right">{formatShortDate(date)}</dd>
                </>
              )}
            </dl>
          ) : (
            <>
              <div className={label}>
                <span aria-hidden="true">Monto</span>
                <MoneyInput aria-label="Monto" className={`${field} h-12 text-right text-xl text-zinc-900`} value={amount} onChange={setAmount} />
              </div>
              {hasDate && (
                <label className={label}>
                  Fecha
                  <input type="date" className={`${field} h-12 text-zinc-900`} value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
              )}
              <button type="button" disabled={busy || !dirty} className={`${big} bg-primary-container text-primary-dark`} onClick={() => attempt(() => save())}>
                Guardar cambios
              </button>
              <button type="button" disabled={busy} className={`${big} text-neg`} onClick={remove}>Eliminar</button>
            </>
          )}
          {error && <p role="alert" className="text-sm text-neg">Error: {error}</p>}
        </div>
      </Sheet>
      {dialog}
    </>
  )
}
