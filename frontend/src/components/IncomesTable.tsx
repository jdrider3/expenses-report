import { useState } from 'react'
import { api, type Income, type IncomeStatus, type Summary } from '../api'
import { formatCOP } from '../util'
import { PATHS, IconButton } from '../ui/icons'
import { MoneyInput } from '../ui/MoneyInput'
import { Section, TableWrap, Th } from '../ui/Section'
import { StatusSelect } from '../ui/StatusSelect'
import { btn, cell, field, t } from '../ui/styles'
import { useBusy } from '../ui/useBusy'

const STATUSES: readonly IncomeStatus[] = ['Pendiente', 'Recibido', 'N/A']

function Row({ e, onChange }: { e: Income; onChange: () => void }) {
  const [amount, setAmount] = useState(e.amount)
  const save = async (next: Income) => {
    await api.saveIncome(next)
    onChange()
  }
  return (
    <tr className={t.tr}>
      <td className={t.td}>{e.source}</td>
      <td className={t.td}>
        <MoneyInput aria-label="Monto" className={`${cell} w-32 text-right`} value={amount} onChange={setAmount} />
      </td>
      <td className={t.td}>
        <StatusSelect value={e.status} options={STATUSES} onChange={(status) => save({ ...e, amount, status })} />
      </td>
      <td className={`${t.td} whitespace-nowrap text-right`}>
        {amount !== e.amount && <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={() => save({ ...e, amount })} />}
        <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteIncome(e.id); onChange() }} />
      </td>
    </tr>
  )
}

export default function IncomesTable({ monthId, rows, summary, onChange }:
  { monthId: number; rows: Income[]; summary: Summary; onChange: () => void }) {
  const [source, setSource] = useState('')
  const [amount, setAmount] = useState(0)
  const [busy, run] = useBusy()

  const add = (ev: React.FormEvent) => {
    ev.preventDefault()
    return run(async () => {
      await api.saveIncome({ monthId, source, amount, status: 'Pendiente' })
      setSource('')
      setAmount(0)
      onChange()
    })
  }

  return (
    <Section title="Ingresos" total={formatCOP(summary.ingresosEsperados)}>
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
      <form onSubmit={add} className="flex flex-wrap items-center gap-2 px-4 py-3">
        <input aria-label="Fuente" placeholder="Fuente" required className={`${field} w-40`} value={source} onChange={(e) => setSource(e.target.value)} />
        <MoneyInput aria-label="Monto" placeholder="Monto" className={`${field} w-40 text-right`} value={amount} onChange={setAmount} />
        <button type="submit" disabled={busy} className={btn.filled}>Agregar ingreso</button>
      </form>
    </Section>
  )
}
