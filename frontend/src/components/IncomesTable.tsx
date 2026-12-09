import { useState } from 'react'
import { api, type Income, type IncomeStatus, type Summary } from '../api'
import { formatCOP } from '../util'
import { EntryDialog, type EntryValues } from '../ui/EntryDialog'
import { PATHS, IconButton } from '../ui/icons'
import { MoneyInput } from '../ui/MoneyInput'
import { useReadOnly } from '../ui/readOnly'
import { Section, TableWrap, Th } from '../ui/Section'
import { StatusSelect } from '../ui/StatusSelect'
import { btn, cell, t } from '../ui/styles'

const STATUSES: readonly IncomeStatus[] = ['Pendiente', 'Recibido', 'N/A']

function Row({ e, onChange }: { e: Income; onChange: () => void }) {
  const [amount, setAmount] = useState(e.amount)
  const readOnly = useReadOnly()
  const save = async (next: Income) => {
    await api.saveIncome(next)
    onChange()
  }
  return (
    <tr className={t.tr}>
      <td className={t.td}>{e.source}</td>
      <td className={t.td}>
        <MoneyInput aria-label="Monto" className={`${cell} w-32 max-xl:min-w-32 text-right`} value={amount} onChange={setAmount} />
      </td>
      <td className={t.td}>
        <StatusSelect value={e.status} options={STATUSES} onChange={(status) => save({ ...e, amount, status })} />
      </td>
      <td className={`${t.td} whitespace-nowrap text-right`}>
        {amount !== e.amount && <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={() => save({ ...e, amount })} />}
        {!readOnly && <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteIncome(e.id); onChange() }} />}
      </td>
    </tr>
  )
}

export default function IncomesTable({ monthId, rows, summary, onChange }:
  { monthId: number; rows: Income[]; summary: Summary; onChange: () => void }) {
  const [adding, setAdding] = useState(false)
  const readOnly = useReadOnly()

  const add = async (v: EntryValues) => {
    await api.saveIncome({ monthId, source: v.name, amount: v.amount, status: 'Pendiente' })
    onChange()
  }

  return (
    <Section title="Ingresos" flow="in" total={formatCOP(summary.ingresosEsperados)}>
      <TableWrap>
        <table className={t.table}>
          <thead><tr><Th>Fuente</Th><Th right>Monto</Th><Th>Estado</Th><Th /></tr></thead>
          <tbody>
            {rows.map((r) => <Row key={`${r.id}-${r.amount}-${r.status}`} e={r} onChange={onChange} />)}
          </tbody>
          <tfoot>
            <tr className={t.foot}>
              <td className={t.td}>Total ingresos</td>
              <td className={`${t.td} text-right`}>{formatCOP(summary.ingresosEsperados)}</td>
              <td className={t.td} colSpan={2}>{formatCOP(summary.ingresosRecibidos)} recibidos</td>
            </tr>
          </tfoot>
        </table>
      </TableWrap>
      {!readOnly && (
        <div className="px-4 py-3">
          <button type="button" className={btn.filled} onClick={() => setAdding(true)}>Agregar ingreso</button>
        </div>
      )}
      {adding && <EntryDialog title="Nuevo ingreso" nameLabel="Fuente" onSubmit={add} onClose={() => setAdding(false)} />}
    </Section>
  )
}
