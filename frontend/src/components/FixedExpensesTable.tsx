import { useState } from 'react'
import { api, type FixedExpense, type FixedStatus, type Summary } from '../api'
import { formatCOP } from '../util'
import { ConceptCell } from '../ui/category'
import { EntryDialog, type EntryValues } from '../ui/EntryDialog'
import { PATHS, IconButton } from '../ui/icons'
import { MoneyInput } from '../ui/MoneyInput'
import { useReadOnly } from '../ui/readOnly'
import { Section, TableWrap, Th } from '../ui/Section'
import { StatusSelect } from '../ui/StatusSelect'
import { btn, cell, t } from '../ui/styles'

const STATUSES: readonly FixedStatus[] = ['Pendiente', 'Pagado', 'N/A']

function Row({ e, onChange }: { e: FixedExpense; onChange: () => void }) {
  const [d, setD] = useState(e)
  const readOnly = useReadOnly()
  const dirty = d.amount !== e.amount || d.dueDate !== e.dueDate

  const save = async (next: FixedExpense) => {
    await api.saveFixed(next)
    onChange()
  }

  return (
    <tr className={t.tr}>
      <td className={t.td}><ConceptCell concept={e.concept} category={e.category} /></td>
      <td className={t.td}>
        {readOnly ? e.dueDate : <input aria-label="Fecha" type="date" className={`${cell} w-36 max-xl:min-w-36`} value={d.dueDate} onChange={(ev) => setD({ ...d, dueDate: ev.target.value })} />}
      </td>
      <td className={t.td}>
        <MoneyInput aria-label="Monto" className={`${cell} w-32 max-xl:min-w-32 text-right`} value={d.amount} onChange={(amount) => setD({ ...d, amount })} />
      </td>
      <td className={t.td}>
        <StatusSelect value={e.status} options={STATUSES} onChange={(status) => save({ ...d, status })} />
      </td>
      <td className={`${t.td} whitespace-nowrap text-right`}>
        {dirty && <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={() => save({ ...d, status: e.status })} />}
        {!readOnly && <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteFixed(e.id); onChange() }} />}
      </td>
    </tr>
  )
}

export default function FixedExpensesTable({ monthId, year, month, rows, summary, className, onChange }:
  { monthId: number; year: number; month: number; rows: FixedExpense[]; summary: Summary; className?: string; onChange: () => void }) {
  const [adding, setAdding] = useState(false)
  const readOnly = useReadOnly()
  const firstDay = `${year}-${String(month).padStart(2, '0')}-01`

  const add = async (v: EntryValues) => {
    await api.saveFixed({ monthId, category: v.category, concept: v.name, dueDate: v.date, amount: v.amount, status: 'Pendiente' })
    onChange()
  }

  return (
    <Section title="Gastos fijos y personales" flow="out" total={formatCOP(summary.gastosFijos)} className={className}>
      <TableWrap>
        <table className={t.table}>
          <thead>
            <tr><Th>Concepto</Th><Th>Fecha</Th><Th right>Monto</Th><Th>Estado</Th><Th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => <Row key={`${r.id}-${r.amount}-${r.dueDate}-${r.status}`} e={r} onChange={onChange} />)}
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
