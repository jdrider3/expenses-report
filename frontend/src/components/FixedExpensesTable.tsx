import { useState } from 'react'
import { api, type FixedExpense, type FixedStatus } from '../api'
import { formatCOP, toInt } from '../util'

const STATUSES: FixedStatus[] = ['Pendiente', 'Pagado', 'N/A']

function Row({ e, onChange }: { e: FixedExpense; onChange: () => void }) {
  const [d, setD] = useState(e)
  const dirty = d.amount !== e.amount || d.dueDate !== e.dueDate

  const save = async (next: FixedExpense) => {
    await api.saveFixed(next)
    onChange()
  }

  return (
    <tr>
      <td>{e.category}</td>
      <td>{e.concept}</td>
      <td><input type="date" value={d.dueDate} onChange={(ev) => setD({ ...d, dueDate: ev.target.value })} /></td>
      <td><input type="number" value={d.amount} onChange={(ev) => setD({ ...d, amount: toInt(ev.target.value) })} /></td>
      <td>
        <select value={e.status} onChange={(ev) => save({ ...d, status: ev.target.value as FixedStatus })}>
          {STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </td>
      <td>
        {dirty && <button onClick={() => save({ ...d, status: e.status })}>Guardar</button>}{' '}
        <button onClick={async () => { await api.deleteFixed(e.id); onChange() }}>Eliminar</button>
      </td>
    </tr>
  )
}

export default function FixedExpensesTable({ monthId, year, month, rows, onChange }:
  { monthId: number; year: number; month: number; rows: FixedExpense[]; onChange: () => void }) {
  const blank = { category: '', concept: '', dueDate: `${year}-${String(month).padStart(2, '0')}-01`, amount: 0 }
  const [n, setN] = useState(blank)
  const total = rows.filter((r) => r.status !== 'N/A').reduce((s, r) => s + r.amount, 0)

  const add = async (ev: React.FormEvent) => {
    ev.preventDefault()
    await api.saveFixed({ monthId, ...n, status: 'Pendiente' })
    setN(blank)
    onChange()
  }

  return (
    <section>
      <h2>Gastos fijos y personales</h2>
      <table border={1} cellPadding={4}>
        <thead>
          <tr><th>Categoría</th><th>Concepto</th><th>Fecha</th><th>Monto</th><th>Estado</th><th></th></tr>
        </thead>
        <tbody>
          {rows.map((r) => <Row key={`${r.id}-${r.amount}-${r.dueDate}-${r.status}`} e={r} onChange={onChange} />)}
        </tbody>
        <tfoot>
          <tr><td colSpan={3}><b>Total gastos</b></td><td colSpan={3}><b>{formatCOP(total)}</b></td></tr>
        </tfoot>
      </table>
      <form onSubmit={add}>
        <b>Agregar gasto:</b>{' '}
        <input placeholder="Categoría" value={n.category} onChange={(e) => setN({ ...n, category: e.target.value })} />{' '}
        <input placeholder="Concepto" required value={n.concept} onChange={(e) => setN({ ...n, concept: e.target.value })} />{' '}
        <input type="date" required value={n.dueDate} onChange={(e) => setN({ ...n, dueDate: e.target.value })} />{' '}
        <input type="number" placeholder="Monto" value={n.amount} onChange={(e) => setN({ ...n, amount: toInt(e.target.value) })} />{' '}
        <button type="submit">Agregar</button>
      </form>
    </section>
  )
}
