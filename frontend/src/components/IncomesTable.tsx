import { useState } from 'react'
import { api, type Income, type IncomeStatus } from '../api'
import { formatCOP, toInt } from '../util'

const STATUSES: IncomeStatus[] = ['Pendiente', 'Recibido', 'N/A']

function Row({ e, onChange }: { e: Income; onChange: () => void }) {
  const [amount, setAmount] = useState(e.amount)
  const save = async (next: Income) => {
    await api.saveIncome(next)
    onChange()
  }
  return (
    <tr>
      <td>{e.source}</td>
      <td><input type="number" value={amount} onChange={(ev) => setAmount(toInt(ev.target.value))} /></td>
      <td>
        <select value={e.status} onChange={(ev) => save({ ...e, amount, status: ev.target.value as IncomeStatus })}>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </td>
      <td>
        {amount !== e.amount && <button onClick={() => save({ ...e, amount })}>Guardar</button>}{' '}
        <button onClick={async () => { await api.deleteIncome(e.id); onChange() }}>Eliminar</button>
      </td>
    </tr>
  )
}

export default function IncomesTable({ monthId, rows, onChange }:
  { monthId: number; rows: Income[]; onChange: () => void }) {
  const [source, setSource] = useState('')
  const [amount, setAmount] = useState(0)
  const total = rows.filter((r) => r.status !== 'N/A').reduce((s, r) => s + r.amount, 0)

  const add = async (ev: React.FormEvent) => {
    ev.preventDefault()
    await api.saveIncome({ monthId, source, amount, status: 'Pendiente' })
    setSource('')
    setAmount(0)
    onChange()
  }

  return (
    <section>
      <h2>Ingresos</h2>
      <table border={1} cellPadding={4}>
        <thead><tr><th>Fuente</th><th>Monto</th><th>Estado</th><th></th></tr></thead>
        <tbody>
          {rows.map((r) => <Row key={`${r.id}-${r.amount}-${r.status}`} e={r} onChange={onChange} />)}
        </tbody>
        <tfoot><tr><td><b>Total ingresos</b></td><td colSpan={3}><b>{formatCOP(total)}</b></td></tr></tfoot>
      </table>
      <form onSubmit={add}>
        <b>Agregar ingreso:</b>{' '}
        <input placeholder="Fuente" required value={source} onChange={(e) => setSource(e.target.value)} />{' '}
        <input type="number" placeholder="Monto" value={amount} onChange={(e) => setAmount(toInt(e.target.value))} />{' '}
        <button type="submit">Agregar</button>
      </form>
    </section>
  )
}
