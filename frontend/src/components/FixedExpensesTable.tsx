import { useState } from 'react'
import { api, type FixedExpense, type FixedStatus, type Summary } from '../api'
import { errorMessage, formatCOP } from '../util'
import { ConceptCell } from '../ui/category'
import { DebtLinkButton } from '../ui/DebtLink'
import { EntryDialog, type EntryValues } from '../ui/EntryDialog'
import { PATHS, IconButton } from '../ui/icons'
import { MoneyInput } from '../ui/MoneyInput'
import { useReadOnly } from '../ui/readOnly'
import { Section, TableWrap, Th } from '../ui/Section'
import { StatusSelect } from '../ui/StatusSelect'
import { btn, cell, t } from '../ui/styles'

const STATUSES: readonly FixedStatus[] = ['Pendiente', 'Pagado', 'N/A']
const CUOTA_STATUSES: readonly FixedStatus[] = ['Pendiente', 'Pagado']

function Row({ e, onChange, onError }: { e: FixedExpense; onChange: () => void; onError: (message: string) => void }) {
  const [d, setD] = useState(e)
  const readOnly = useReadOnly()
  const fixedByDebt = readOnly || !!e.debtId
  const dirty = d.amount !== e.amount || d.dueDate !== e.dueDate

  const save = async (next: FixedExpense) => {
    onError('')
    try {
      await api.saveFixed(next)
    } catch (err) {
      onError(errorMessage(err))
      return
    }
    onChange()
  }

  return (
    <tr className={t.tr}>
      <td className={t.td}>
        <ConceptCell concept={e.concept} category={e.category} />
      </td>
      <td className={t.td}>
        {e.debtId
          ? <input aria-label="Fecha de la cuota" type="date" readOnly className={`${cell} w-36 max-xl:min-w-36 hover:bg-transparent`} value={e.dueDate} />
          : readOnly ? e.dueDate : <input aria-label="Fecha" type="date" className={`${cell} w-36 max-xl:min-w-36`} value={d.dueDate} onChange={(ev) => setD({ ...d, dueDate: ev.target.value })} />}
      </td>
      <td className={t.td}>
        {e.debtId
          ? <span className="block px-2 py-1.5 text-right">{formatCOP(e.amount)}</span>
          : <MoneyInput aria-label="Monto" className={`${cell} w-32 max-xl:min-w-32 text-right`} value={d.amount} onChange={(amount) => setD({ ...d, amount })} />}
      </td>
      <td className={t.td}>
        <StatusSelect value={e.status} options={e.debtId ? CUOTA_STATUSES : STATUSES} onChange={(status) => save({ ...d, status })} />
      </td>
      <td className={`${t.td} whitespace-nowrap text-right`}>
        {e.debtId && <DebtLinkButton id={e.debtId} />}
        {dirty && <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={() => save({ ...d, status: e.status })} />}
        {!fixedByDebt && <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteFixed(e.id); onChange() }} />}
      </td>
    </tr>
  )
}

export default function FixedExpensesTable({ monthId, year, month, rows, summary, className, onChange }:
  { monthId: number; year: number; month: number; rows: FixedExpense[]; summary: Summary; className?: string; onChange: () => void }) {
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const readOnly = useReadOnly()
  const firstDay = `${year}-${String(month).padStart(2, '0')}-01`

  const add = async (v: EntryValues) => {
    await api.saveFixed({ monthId, category: v.category, concept: v.name, dueDate: v.date, amount: v.amount, status: 'Pendiente' })
    onChange()
  }

  return (
    <Section title="Gastos fijos y personales" flow="out" total={formatCOP(summary.gastosFijos)} className={className}>
      {error && <p role="alert" className="px-4 pb-2 text-sm text-neg">Error: {error}</p>}
      <TableWrap>
        <table className={t.table}>
          <thead>
            <tr><Th>Concepto</Th><Th>Fecha</Th><Th right>Monto</Th><Th>Estado</Th><Th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => <Row key={`${r.id}-${r.amount}-${r.dueDate}-${r.status}`} e={r} onChange={onChange} onError={setError} />)}
          </tbody>
          <tfoot>
            <tr className={t.foot}>
              <td className={t.td} colSpan={2}>Total gastos</td>
              <td className={`${t.td} text-right`}>{formatCOP(summary.gastosFijos)}</td>
              <td className={t.td} colSpan={2}>{formatCOP(summary.gastosPagados)} pagados</td>
            </tr>
          </tfoot>
        </table>
      </TableWrap>
      {!readOnly && (
        <div className="px-4 py-3">
          <button type="button" className={btn.filled} onClick={() => setAdding(true)}>Agregar gasto</button>
        </div>
      )}
      {adding && (
        <EntryDialog title="Nuevo gasto fijo" nameLabel="Concepto" withCategory date={firstDay} onSubmit={add} onClose={() => setAdding(false)} />
      )}
    </Section>
  )
}
