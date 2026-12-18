import { useState } from 'react'
import { api, type Summary, type VariableExpense } from '../api'
import { formatCOP, formatSigned, fundLevel, monthElapsed, spendPace, today, withRunningBalance } from '../util'
import { LEVEL_LABEL, LEVEL_TEXT } from '../ui/fundLevel'
import { CategoryTag } from '../ui/category'
import { OverspendNotice } from './OverspendNotice'
import { EntryDialog, type EntryValues } from '../ui/EntryDialog'
import { PATHS, IconButton } from '../ui/icons'
import { useReadOnly } from '../ui/readOnly'
import { Section, TableWrap, Th } from '../ui/Section'
import { btn, t } from '../ui/styles'

function ExpenseRow({ v, available, budget, onChange }: { v: VariableExpense; available: number; budget: number; onChange: () => void }) {
  const readOnly = useReadOnly()
  return (
    <tr className={t.tr}>
      <td className={t.td}>{v.date}</td>
      <td className={t.td}>{v.concept}</td>
      <td className={t.td}><CategoryTag category={v.category} /></td>
      <td className={`${t.td} text-right`}>{formatCOP(v.amount)}</td>
      <td className={`${t.td} text-right ${LEVEL_TEXT[fundLevel(available, budget)]}`}>{formatSigned(available)}</td>
      <td className={`${t.td} text-right`}>
        {!readOnly && <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteVariable(v.id); onChange() }} />}
      </td>
    </tr>
  )
}

export default function OtherExpensesTable({ monthId, year, month, rows, summary, className, onChange }:
  { monthId: number; year: number; month: number; rows: VariableExpense[]; summary: Summary; className?: string; onChange: () => void }) {
  const [adding, setAdding] = useState(false)
  // Set once an expense is added: from then on the notice shows for as long as the budget is overspent.
  const [added, setAdded] = useState(false)
  const readOnly = useReadOnly()
  const level = fundLevel(summary.disponibleFondo, summary.presupuestoFondo)
  const pace = spendPace(summary.gastadoFondo, summary.presupuestoFondo, monthElapsed(year, month))
  const ordered = withRunningBalance(rows, summary.presupuestoFondo)

  const add = async (v: EntryValues) => {
    await api.saveVariable({ monthId, date: v.date, concept: v.name, category: v.category, amount: v.amount })
    setAdded(true)
    onChange()
  }

  return (
    <Section title="Gastos del día a día" flow="out" neutralTotal total={`Disponible ${formatSigned(summary.disponibleFondo)}${level === 'over' ? ' · Excedido' : ''}`} className={className}>
      {added && summary.disponibleFondo < 0 && <OverspendNotice s={summary} onDismiss={() => setAdded(false)} />}
      {(LEVEL_LABEL[level] || pace?.ahead) && (
        <ul className="px-4 pb-1 text-xs">
          {LEVEL_LABEL[level] && <li className={`font-medium ${LEVEL_TEXT[level]}`}>{LEVEL_LABEL[level]}</li>}
          {pace?.ahead && (
            <li className="text-warn">
              Ritmo de gasto alto: {Math.round(pace.spentShare * 100)}% del presupuesto gastado, {Math.round(pace.elapsed * 100)}% del mes transcurrido.
            </li>
          )}
        </ul>
      )}
      <TableWrap>
        <table className={t.table}>
          <thead><tr><Th>Fecha</Th><Th>Concepto</Th><Th>Categoría</Th><Th right>Monto</Th><Th right>Disponible</Th><Th /></tr></thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td className={`${t.td} text-zinc-500`} colSpan={6}>Sin gastos registrados este mes.</td></tr>
            )}
            {ordered.map(({ row, available }) => (
              <ExpenseRow key={row.id} v={row} available={available} budget={summary.presupuestoFondo} onChange={onChange} />
            ))}
          </tbody>
          <tfoot>
            <tr className={t.foot}>
              <td className={t.td} colSpan={3}>Gastado de {formatCOP(summary.presupuestoFondo)}</td>
              <td className={`${t.td} text-right`}>{formatCOP(summary.gastadoFondo)}</td>
              <td className={t.td} />
              <td className={t.td} />
            </tr>
            <tr className={t.foot}>
              <td className={t.td} colSpan={3}>Disponible</td>
              <td className={`${t.td} text-right ${LEVEL_TEXT[level]}`}>{formatSigned(summary.disponibleFondo)}</td>
              <td className={t.td} />
              <td className={t.td} />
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
        <EntryDialog title="Nuevo gasto" nameLabel="Concepto" withCategory date={today()} onSubmit={add} onClose={() => setAdding(false)} />
      )}
    </Section>
  )
}
