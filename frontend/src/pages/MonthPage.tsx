import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, type MonthDetail } from '../api'
import { monthLabel } from '../util'
import SummaryBox from '../components/SummaryBox'
import FixedExpensesTable from '../components/FixedExpensesTable'
import IncomesTable from '../components/IncomesTable'
import FundSection from '../components/FundSection'

export default function MonthPage() {
  const id = Number(useParams().id)
  const [d, setD] = useState<MonthDetail | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(
    () => api.getMonth(id).then(setD).catch((e) => setError(e.message)),
    [id],
  )
  useEffect(() => { load() }, [load])

  if (error) return <main><p role="alert">Error: {error}</p><Link to="/">Volver</Link></main>
  if (!d) return <main>Cargando…</main>

  return (
    <main>
      <p><Link to="/">← Meses</Link></p>
      <h1>{monthLabel(d.month.year, d.month.month)}</h1>
      <SummaryBox s={d.summary} />
      <IncomesTable monthId={id} rows={d.incomes} onChange={load} />
      <FixedExpensesTable monthId={id} year={d.month.year} month={d.month.month} rows={d.fixed} onChange={load} />
      <FundSection monthId={id} contributions={d.contributions} variable={d.variable} summary={d.summary} onChange={load} />
    </main>
  )
}
