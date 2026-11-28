import { useState } from 'react'
import { api, type FixedExpense, type FixedStatus, type Summary } from '../api'
import { formatCOP } from '../util'
import { ConceptCell, useRowClass } from '../prototype/category'
import { PATHS, IconButton } from '../ui/icons'
import { MoneyInput } from '../ui/MoneyInput'
import { Section, TableWrap, Th } from '../ui/Section'
import { StatusSelect } from '../ui/StatusSelect'
import { btn, cell, field, t } from '../ui/styles'
import { useBusy } from '../ui/useBusy'

const STATUSES: readonly FixedStatus[] = ['Pendiente', 'Pagado', 'N/A']

function Row({ e, onChange }: { e: FixedExpense; onChange: () => void }) {
  const [d, setD] = useState(e)
  const dirty = d.amount !== e.amount || d.dueDate !== e.dueDate
  const rowClass = useRowClass(e.category)

  const save = async (next: FixedExpense) => {
    await api.saveFixed(next)
    onChange()
  }

  return (
    <tr className={rowClass}>
      <td className={t.td}><ConceptCell concept={e.concept} category={e.category} /></td>
      <td className={t.td}>
        <input aria-label="Fecha" type="date" className={`${cell} w-36`} value={d.dueDate} onChange={(ev) => setD({ ...d, dueDate: ev.target.value })} />
      </td>
      <td className={t.td}>
        <MoneyInput aria-label="Monto" className={`${cell} w-32 text-right`} value={d.amount} onChange={(amount) => setD({ ...d, amount })} />
      </td>
      <td className={t.td}>
        <StatusSelect value={e.status} options={STATUSES} onChange={(status) => save({ ...d, status })} />
      </td>
      <td className={`${t.td} whitespace-nowrap text-right`}>
        {dirty && <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={() => save({ ...d, status: e.status })} />}
        <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteFixed(e.id); onChange() }} />
      </td>
    </tr>
  )
}

export default function FixedExpensesTable({ monthId, year, month, rows, summary, className, onChange }:
  { monthId: number; year: number; month: number; rows: FixedExpense[]; summary: Summary; className?: string; onChange: () => void }) {
  const blank = { category: '', concept: '', dueDate: `${year}-${String(month).padStart(2, '0')}-01`, amount: 0 }
  const [n, setN] = useState(blank)
  const [busy, run] = useBusy()

  const add = (ev: React.FormEvent) => {
    ev.preventDefault()
    return run(async () => {
      await api.saveFixed({ monthId, ...n, status: 'Pendiente' })
      setN(blank)
      onChange()
    })
  }

  return (
    <Section title="Gastos fijos y personales" total={formatCOP(summary.gastosFijos)} className={className}>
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
      <form onSubmit={add} className="flex flex-wrap items-center gap-2 px-4 py-3">
        <input aria-label="Categoría" placeholder="Categoría" className={`${field} w-40`} value={n.category} onChange={(e) => setN({ ...n, category: e.target.value })} />
        <input aria-label="Concepto" placeholder="Concepto" required className={`${field} w-48`} value={n.concept} onChange={(e) => setN({ ...n, concept: e.target.value })} />
        <input aria-label="Fecha" type="date" required className={field} value={n.dueDate} onChange={(e) => setN({ ...n, dueDate: e.target.value })} />
        <MoneyInput aria-label="Monto" placeholder="Monto" className={`${field} w-40 text-right`} value={n.amount} onChange={(amount) => setN({ ...n, amount })} />
        <button type="submit" disabled={busy} className={btn.filled}>Agregar gasto</button>
      </form>
    </Section>
  )
}
