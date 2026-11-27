import { useState } from 'react'
import { api, type Contribution, type Summary, type VariableExpense } from '../api'
import { formatCOP, toInt, today } from '../util'

function ContributionRow({ c, onChange }: { c: Contribution; onChange: () => void }) {
  const [amount, setAmount] = useState(c.amount)
  return (
    <tr>
      <td>Aporte Quincena {c.quincena}</td>
      <td><input type="number" value={amount} onChange={(e) => setAmount(toInt(e.target.value))} /></td>
      <td>{amount !== c.amount && (
        <button onClick={async () => { await api.updateContribution(c.id, amount); onChange() }}>Guardar</button>
      )}</td>
    </tr>
  )
}

function VariableRow({ v, onChange }: { v: VariableExpense; onChange: () => void }) {
  return (
    <tr>
      <td>{v.date}</td>
      <td>{v.concept}</td>
      <td>{v.category}</td>
      <td>{formatCOP(v.amount)}</td>
      <td><button onClick={async () => { await api.deleteVariable(v.id); onChange() }}>Eliminar</button></td>
    </tr>
  )
}

export default function FundSection({ monthId, contributions, variable, summary, onChange }:
  { monthId: number; contributions: Contribution[]; variable: VariableExpense[]; summary: Summary; onChange: () => void }) {
  const blank = { date: today(), concept: '', category: '', amount: 0 }
  const [n, setN] = useState(blank)

  const add = async (ev: React.FormEvent) => {
    ev.preventDefault()
    await api.saveVariable({ monthId, ...n })
    setN(blank)
    onChange()
  }

  return (
    <section>
      <h2>Fondo común</h2>

      <h3>Aportes quincenales</h3>
      <table border={1} cellPadding={4}>
        <thead><tr><th>Concepto</th><th>Monto</th><th></th></tr></thead>
        <tbody>
          {contributions.map((c) => <ContributionRow key={`${c.id}-${c.amount}`} c={c} onChange={onChange} />)}
        </tbody>
        <tfoot><tr><td><b>Total presupuesto</b></td><td colSpan={2}><b>{formatCOP(summary.presupuestoFondo)}</b></td></tr></tfoot>
      </table>

      <h3>Gastos puntuales</h3>
      <table border={1} cellPadding={4}>
        <thead><tr><th>Fecha</th><th>Concepto</th><th>Categoría</th><th>Monto</th><th></th></tr></thead>
        <tbody>
          {variable.map((v) => <VariableRow key={v.id} v={v} onChange={onChange} />)}
        </tbody>
        <tfoot>
          <tr><td colSpan={3}><b>Gastado</b></td><td colSpan={2}><b>{formatCOP(summary.gastadoFondo)}</b></td></tr>
          <tr><td colSpan={3}><b>Disponible</b></td><td colSpan={2}><b>{formatCOP(summary.disponibleFondo)}</b></td></tr>
        </tfoot>
      </table>
      <form onSubmit={add}>
        <b>Agregar gasto puntual:</b>{' '}
        <input type="date" required value={n.date} onChange={(e) => setN({ ...n, date: e.target.value })} />{' '}
        <input placeholder="Concepto" required value={n.concept} onChange={(e) => setN({ ...n, concept: e.target.value })} />{' '}
        <input placeholder="Categoría" value={n.category} onChange={(e) => setN({ ...n, category: e.target.value })} />{' '}
        <input type="number" placeholder="Monto" value={n.amount} onChange={(e) => setN({ ...n, amount: toInt(e.target.value) })} />{' '}
        <button type="submit">Agregar</button>
      </form>
    </section>
  )
}
