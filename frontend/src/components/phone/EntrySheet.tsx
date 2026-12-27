import { useState } from 'react'
import { api, type FixedExpense, type Income, type VariableExpense } from '../../api'
import { DebtLink } from '../../ui/DebtLink'
import { modalLabel } from '../../ui/Modal'
import { Sheet } from '../../ui/Sheet'
import { field, phoneBtn } from '../../ui/styles'
import { formatCOP, formatShortDate, formatSigned } from '../../util'
import { MoneyField } from './MoneyField'
import { useSheetAction } from './useSheetAction'
import { StatusChip } from './StatusChip'

export type Entry =
  | { kind: 'fixed'; e: FixedExpense }
  | { kind: 'income'; e: Income }
  | { kind: 'variable'; e: VariableExpense; available: number }

export interface Change { message: string; undo: () => Promise<unknown> }

export const entryName = (entry: Entry) => (entry.kind === 'income' ? entry.e.source : entry.e.concept)

type Status = FixedExpense['status'] | Income['status']

function actionsOf(entry: Entry) {
  switch (entry.kind) {
    case 'fixed':
      return {
        date: entry.e.dueDate,
        done: 'Pagado' as Status,
        save: (amount: number, date: string, status?: Status) =>
          api.saveFixed({ ...entry.e, amount, dueDate: date, status: (status ?? entry.e.status) as FixedExpense['status'] }),
        restore: () => api.saveFixed(entry.e),
        remove: () => api.deleteFixed(entry.e.id),
      }
    case 'income':
      return {
        date: undefined,
        done: 'Recibido' as Status,
        save: (amount: number, _date: string, status?: Status) =>
          api.saveIncome({ ...entry.e, amount, status: (status ?? entry.e.status) as Income['status'] }),
        restore: () => api.saveIncome(entry.e),
        remove: () => api.deleteIncome(entry.e.id),
      }
    case 'variable':
      return {
        date: entry.e.date,
        done: undefined,
        save: (amount: number, date: string) => api.saveVariable({ ...entry.e, amount, date }),
        restore: undefined,
        remove: () => api.deleteVariable(entry.e.id),
      }
  }
}

interface Props {
  entry: Entry
  locked: boolean
  onClose: () => void
  onSaved: (change?: Change) => Promise<unknown>
}

export function EntrySheet({ entry, locked, onClose, onSaved }: Props) {
  const actions = actionsOf(entry)
  const [amountEdit, setAmount] = useState<number | null>(null)
  const [dateEdit, setDate] = useState<string | null>(null)
  const amount = amountEdit ?? entry.e.amount
  const date = dateEdit ?? actions.date ?? ''
  const { error, busy, attempt, remove, dialog } = useSheetAction(onClose)
  const name = entryName(entry)
  const debtId = entry.kind === 'fixed' ? entry.e.debtId : undefined
  const hasDate = actions.date !== undefined
  const done = actions.done ?? ''
  const dirty = amount !== entry.e.amount || date !== (actions.date ?? '')

  const write = (work: () => Promise<unknown>, change?: Change) => attempt(async () => { await work(); await onSaved(change) })
  const mark = (status: Status) =>
    write(() => actions.save(amount, date, status), { message: `${name}: ${status}`, undo: async () => { await actions.restore?.() } })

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
                  <button type="button" disabled={busy} className={`${phoneBtn.pill} bg-ok text-white`} onClick={() => mark(done as Status)}>
                    Marcar como {done.toLowerCase()} · {formatCOP(amount)}
                  </button>
                  {!debtId && <button type="button" disabled={busy} className={`${phoneBtn.pill} text-muted`} onClick={() => mark('N/A')}>No aplica este mes</button>}
                </>
              ) : (
                <button type="button" disabled={busy} className={`${phoneBtn.pill} border border-primary bg-white text-primary`} onClick={() => mark('Pendiente')}>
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
          {debtId && <DebtLink id={debtId} className="py-2 text-center text-primary underline" />}
          {locked || debtId ? (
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
              <MoneyField value={amount} onChange={setAmount} />
              {hasDate && (
                <label className={modalLabel}>
                  Fecha
                  <input type="date" className={`${field} h-12 text-zinc-900`} value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
              )}
              <button type="button" disabled={busy || !dirty} className={`${phoneBtn.pill} bg-primary-container text-primary-dark`} onClick={() => write(() => actions.save(amount, date))}>
                Guardar cambios
              </button>
              <button type="button" disabled={busy} className={`${phoneBtn.pill} text-neg`} onClick={() => remove(name, async () => { await actions.remove(); await onSaved() })}>Eliminar</button>
            </>
          )}
          {error && <p role="alert" className="text-sm text-neg">Error: {error}</p>}
        </div>
      </Sheet>
      {dialog}
    </>
  )
}
