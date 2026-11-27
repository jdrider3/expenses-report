import { useEffect, useState } from 'react'
import { api, type FixedTemplate, type IncomeTemplate } from '../api'
import { toInt } from '../util'

function FixedRow({ t, onChange }: { t: FixedTemplate; onChange: () => void }) {
  const [d, setD] = useState(t)
  const dirty = JSON.stringify(d) !== JSON.stringify(t)
  return (
    <tr>
      <td><input value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })} /></td>
      <td><input value={d.concept} onChange={(e) => setD({ ...d, concept: e.target.value })} /></td>
      <td><input type="number" min={1} max={31} value={d.dueDay} onChange={(e) => setD({ ...d, dueDay: toInt(e.target.value) })} /></td>
      <td><input type="number" value={d.defaultAmount} onChange={(e) => setD({ ...d, defaultAmount: toInt(e.target.value) })} /></td>
      <td><input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} /></td>
      <td>
        {dirty && <button onClick={async () => { await api.saveFixedTemplate(d); onChange() }}>Guardar</button>}{' '}
        <button onClick={async () => { await api.deleteFixedTemplate(t.id); onChange() }}>Eliminar</button>
      </td>
    </tr>
  )
}

function IncomeRow({ t, onChange }: { t: IncomeTemplate; onChange: () => void }) {
  const [d, setD] = useState(t)
  const dirty = JSON.stringify(d) !== JSON.stringify(t)
  return (
    <tr>
      <td><input value={d.source} onChange={(e) => setD({ ...d, source: e.target.value })} /></td>
      <td><input type="number" value={d.defaultAmount} onChange={(e) => setD({ ...d, defaultAmount: toInt(e.target.value) })} /></td>
      <td><input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} /></td>
      <td>
        {dirty && <button onClick={async () => { await api.saveIncomeTemplate(d); onChange() }}>Guardar</button>}{' '}
        <button onClick={async () => { await api.deleteIncomeTemplate(t.id); onChange() }}>Eliminar</button>
      </td>
    </tr>
  )
}

export default function TemplatesPage() {
  const [fixed, setFixed] = useState<FixedTemplate[]>([])
  const [incomes, setIncomes] = useState<IncomeTemplate[]>([])
  const [nf, setNf] = useState({ category: '', concept: '', dueDay: 1, defaultAmount: 0, active: true })
  const [ni, setNi] = useState({ source: '', defaultAmount: 0, active: true })

  const load = () => {
    api.listFixedTemplates().then(setFixed)
    api.listIncomeTemplates().then(setIncomes)
  }
  useEffect(load, [])

  return (
    <main>
      <h1>Plantillas recurrentes</h1>
      <p>Se copian a cada mes nuevo. Cambiarlas no modifica meses ya creados.</p>

      <h2>Gastos fijos</h2>
      <table border={1} cellPadding={4}>
        <thead><tr><th>Categoría</th><th>Concepto</th><th>Día</th><th>Monto</th><th>Activo</th><th></th></tr></thead>
        <tbody>{fixed.map((t) => <FixedRow key={`${t.id}-${JSON.stringify(t)}`} t={t} onChange={load} />)}</tbody>
      </table>
      <form onSubmit={async (e) => { e.preventDefault(); await api.saveFixedTemplate(nf); setNf({ ...nf, concept: '' }); load() }}>
        <b>Agregar:</b>{' '}
        <input placeholder="Categoría" value={nf.category} onChange={(e) => setNf({ ...nf, category: e.target.value })} />{' '}
        <input placeholder="Concepto" required value={nf.concept} onChange={(e) => setNf({ ...nf, concept: e.target.value })} />{' '}
        <input type="number" min={1} max={31} value={nf.dueDay} onChange={(e) => setNf({ ...nf, dueDay: toInt(e.target.value) })} />{' '}
        <input type="number" value={nf.defaultAmount} onChange={(e) => setNf({ ...nf, defaultAmount: toInt(e.target.value) })} />{' '}
        <button type="submit">Agregar</button>
      </form>

      <h2>Fuentes de ingreso</h2>
      <table border={1} cellPadding={4}>
        <thead><tr><th>Fuente</th><th>Monto</th><th>Activo</th><th></th></tr></thead>
        <tbody>{incomes.map((t) => <IncomeRow key={`${t.id}-${JSON.stringify(t)}`} t={t} onChange={load} />)}</tbody>
      </table>
      <form onSubmit={async (e) => { e.preventDefault(); await api.saveIncomeTemplate(ni); setNi({ ...ni, source: '' }); load() }}>
        <b>Agregar:</b>{' '}
        <input placeholder="Fuente" required value={ni.source} onChange={(e) => setNi({ ...ni, source: e.target.value })} />{' '}
        <input type="number" value={ni.defaultAmount} onChange={(e) => setNi({ ...ni, defaultAmount: toInt(e.target.value) })} />{' '}
        <button type="submit">Agregar</button>
      </form>
    </main>
  )
}
