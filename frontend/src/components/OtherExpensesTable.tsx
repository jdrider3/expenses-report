import { useState } from 'react'
import { api, type Summary, type VariableExpense } from '../api'
import { formatCOP, today } from '../util'
import { CategoryTag } from '../ui/category'
import { EntryDialog, type EntryValues } from '../ui/EntryDialog'
import { PATHS, IconButton } from '../ui/icons'
import { Section, TableWrap, Th } from '../ui/Section'
import { btn, t } from '../ui/styles'

function ExpenseRow({ v, onChange }: { v: VariableExpense; onChange: () => void }) {
  return (
    <tr className={t.tr}>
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
  const [adding, setAdding] = useState(false)

  const add = async (v: EntryValues) => {
    await api.saveVariable({ monthId, date: v.date, concept: v.name, category: v.category, amount: v.amount })
    onChange()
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
      <div className="px-4 py-3">
        <button type="button" className={btn.filled} onClick={() => setAdding(true)}>Agregar gasto</button>
      </div>
      {adding && (
        <EntryDialog title="Nuevo gasto" nameLabel="Concepto" withCategory date={today()} onSubmit={add} onClose={() => setAdding(false)} />
      )}
    </Section>
  )
}
