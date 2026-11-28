import { useState } from 'react'
import { api, type Summary, type VariableExpense } from '../api'
import { formatCOP, today } from '../util'
import { CategoryTag, useRowClass } from '../prototype/category'
import { PATHS, IconButton } from '../ui/icons'
import { MoneyInput } from '../ui/MoneyInput'
import { Section, TableWrap, Th } from '../ui/Section'
import { btn, field, t } from '../ui/styles'
import { useBusy } from '../ui/useBusy'

function ExpenseRow({ v, onChange }: { v: VariableExpense; onChange: () => void }) {
  const rowClass = useRowClass(v.category)
  return (
    <tr className={rowClass}>
      <td className={t.td}>{v.date}</td>
      <td className={t.td}>{v.concept}</td>
      <td className={t.td}><CategoryTag category={v.category} /></td>
      <td className={`${t.td} text-right`}>{formatCOP(v.amount)}</td>
      <td className={`${t.td} text-right`}>
        <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteVariable(v.id); onChange() }} />
      </td>
    </tr>
  )
}

export default function OtherExpensesTable({ monthId, rows, summary, className, onChange }:
  { monthId: number; rows: VariableExpense[]; summary: Summary; className?: string; onChange: () => void }) {
  const blank = { date: today(), concept: '', category: '', amount: 0 }
  const [n, setN] = useState(blank)
  const [busy, run] = useBusy()

  const add = (ev: React.FormEvent) => {
    ev.preventDefault()
    return run(async () => {
      await api.saveVariable({ monthId, ...n })
      setN(blank)
      onChange()
    })
  }

  return (
    <Section title="Otros gastos" total={`Disponible ${formatCOP(summary.disponibleFondo)}`} className={className}>
      <TableWrap>
        <table className={t.table}>
          <thead><tr><Th>Fecha</Th><Th>Concepto</Th><Th>Categoría</Th><Th right>Monto</Th><Th /></tr></thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td className={`${t.td} text-zinc-500`} colSpan={5}>Sin gastos registrados este mes.</td></tr>
            )}
            {rows.map((v) => <ExpenseRow key={v.id} v={v} onChange={onChange} />)}
          </tbody>
          <tfoot>
            <tr className={t.foot}>
              <td className={t.td} colSpan={3}>Gastado de {formatCOP(summary.presupuestoFondo)}</td>
              <td className={`${t.td} text-right`}>{formatCOP(summary.gastadoFondo)}</td>
              <td className={t.td} />
            </tr>
            <tr className={t.foot}>
              <td className={t.td} colSpan={3}>Disponible</td>
              <td className={`${t.td} text-right`}>{formatCOP(summary.disponibleFondo)}</td>
              <td className={t.td} />
            </tr>
          </tfoot>
        </table>
      </TableWrap>
      <form onSubmit={add} className="flex flex-wrap items-center gap-2 px-4 py-3">
        <input aria-label="Fecha" type="date" required className={field} value={n.date} onChange={(e) => setN({ ...n, date: e.target.value })} />
        <input aria-label="Concepto" placeholder="Concepto" required className={`${field} w-48`} value={n.concept} onChange={(e) => setN({ ...n, concept: e.target.value })} />
        <input aria-label="Categoría" placeholder="Categoría" className={`${field} w-40`} value={n.category} onChange={(e) => setN({ ...n, category: e.target.value })} />
        <MoneyInput aria-label="Monto" placeholder="Monto" className={`${field} w-40 text-right`} value={n.amount} onChange={(amount) => setN({ ...n, amount })} />
        <button type="submit" disabled={busy} className={btn.filled}>Agregar gasto</button>
      </form>
    </Section>
  )
}
