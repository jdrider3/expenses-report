import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, type Month } from '../api'
import { MONTH_NAMES, monthLabel } from '../util'

export default function MonthsPage() {
  const nav = useNavigate()
  const now = new Date()
  const [months, setMonths] = useState<Month[]>([])
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [copyPrevious, setCopyPrevious] = useState(true)
  const [error, setError] = useState('')

  const load = () => api.listMonths().then(setMonths).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    try {
      const d = await api.createMonth(year, month, copyPrevious)
      nav(`/meses/${d.month.id}`)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const remove = async (m: Month) => {
    if (!confirm(`¿Eliminar ${monthLabel(m.year, m.month)} y todos sus datos?`)) return
    await api.deleteMonth(m.id)
    load()
  }

  return (
    <main>
      <h1>Control de gastos e ingresos</h1>
      {error && <p role="alert">Error: {error}</p>}

      <h2>Crear mes</h2>
      <form onSubmit={create}>
        <label>Año <input type="number" value={year} onChange={(e) => setYear(+e.target.value)} /></label>{' '}
        <label>Mes{' '}
          <select value={month} onChange={(e) => setMonth(+e.target.value)}>
            {MONTH_NAMES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
          </select>
        </label>{' '}
        <label>
          <input type="checkbox" checked={copyPrevious} onChange={(e) => setCopyPrevious(e.target.checked)} />
          {' '}Copiar montos del mes anterior
        </label>{' '}
        <button type="submit">Crear</button>
      </form>

      <h2>Meses</h2>
      {months.length === 0 ? <p>Aún no hay meses. Crea el primero arriba.</p> : (
        <ul>
          {months.map((m) => (
            <li key={m.id}>
              <Link to={`/meses/${m.id}`}>{monthLabel(m.year, m.month)}</Link>{' '}
              <button onClick={() => remove(m)}>Eliminar</button>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
