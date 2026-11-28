import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, type MonthDetail } from '../api'
import { monthLabel } from '../util'
import SummaryBox from '../components/SummaryBox'
import FixedExpensesTable from '../components/FixedExpensesTable'
import IncomesTable from '../components/IncomesTable'
import ContributionsCard from '../components/ContributionsCard'
import OtherExpensesTable from '../components/OtherExpensesTable'
import { PrototypeSwitcher } from '../prototype/variant'

export default function MonthPage() {
  const id = Number(useParams().id)
  const [d, setD] = useState<MonthDetail | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(
    () => api.getMonth(id).then(setD).catch((e) => setError(e.message)),
    [id],
  )
  useEffect(() => { load() }, [load])

  if (error) {
    return (
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>
        <Link to="/" className="mt-3 inline-block text-primary hover:underline">Volver</Link>
      </main>
    )
  }
  if (!d) return <main className="p-6 text-zinc-500">Cargando…</main>

  return (
    <main className="mx-auto max-w-[1400px] p-4 sm:p-6">
      <Link to="/" className="text-primary hover:underline">← Meses</Link>
      <h1 className="mt-1 mb-4 text-2xl font-medium">{monthLabel(d.month.year, d.month.month)}</h1>
      <SummaryBox s={d.summary} />
      <div className="grid gap-4 xl:grid-cols-12">
        <FixedExpensesTable
          className="xl:col-span-7"
          monthId={id}
          year={d.month.year}
          month={d.month.month}
          rows={d.fixed}
          summary={d.summary}
          onChange={load}
        />
        <div className="flex flex-col gap-4 xl:col-span-5">
          <IncomesTable monthId={id} rows={d.incomes} summary={d.summary} onChange={load} />
          <ContributionsCard contributions={d.contributions} summary={d.summary} onChange={load} />
        </div>
        <OtherExpensesTable className="xl:col-span-12" monthId={id} rows={d.variable} summary={d.summary} onChange={load} />
      </div>
      <PrototypeSwitcher />
    </main>
  )
}
