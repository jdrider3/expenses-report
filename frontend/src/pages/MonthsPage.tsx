import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, type Month } from '../api'
import { MONTH_NAMES, monthLabel } from '../util'

const field =
  'h-10 rounded-md border border-zinc-300 bg-white px-3 focus:border-primary focus:outline-2 focus:outline-primary'

export default function MonthsPage() {
  const nav = useNavigate()
  const now = new Date()
  const [months, setMonths] = useState<Month[]>([])
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [copyPrevious, setCopyPrevious] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => api.listMonths().then(setMonths).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const d = await api.createMonth(year, month, copyPrevious)
      nav(`/meses/${d.month.id}`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (m: Month) => {
    if (!confirm(`¿Eliminar ${monthLabel(m.year, m.month)} y todos sus datos?`)) return
    await api.deleteMonth(m.id)
    load()
  }

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <h1 className="text-2xl font-medium">Control de gastos e ingresos</h1>
      {error && (
        <p role="alert" className="rounded-lg bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>
      )}

      <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-black/5">
        <h2 className="mb-3 text-base font-medium">Crear mes</h2>
        <form onSubmit={create} className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-xs text-zinc-500">
            Año
            <input type="number" className={`${field} w-28 text-sm text-zinc-900`} value={year} onChange={(e) => setYear(+e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-zinc-500">
            Mes
            <select className={`${field} w-44 text-sm text-zinc-900`} value={month} onChange={(e) => setMonth(+e.target.value)}>
              {MONTH_NAMES.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
            </select>
          </label>
          <button
            type="submit"
            disabled={busy}
            className="h-10 rounded-full bg-primary px-6 font-medium text-white shadow-sm hover:bg-primary/90 disabled:opacity-50"
          >
            Crear
          </button>
          <label className="flex basis-full items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={copyPrevious}
              onChange={(e) => setCopyPrevious(e.target.checked)}
            />
            <span>
              Copiar montos del mes anterior
              <span className="block text-xs text-zinc-500">Si lo desmarcas, se usan los montos de las plantillas.</span>
            </span>
          </label>
        </form>
      </section>

      <section className="rounded-xl bg-white shadow-sm ring-1 ring-black/5">
        <h2 className="px-4 pt-4 pb-2 text-base font-medium">Meses</h2>
        {months.length === 0 ? (
          <p className="px-4 pb-4 text-zinc-500">Aún no hay meses. Crea el primero arriba.</p>
        ) : (
          <ul>
            {months.map((m) => (
              <li key={m.id} className="flex h-12 items-center justify-between border-t border-zinc-100 px-4 hover:bg-primary-container/40">
                <Link className="font-medium text-primary hover:underline" to={`/meses/${m.id}`}>{monthLabel(m.year, m.month)}</Link>
                <button className="rounded-full px-3 py-1 text-neg hover:bg-neg/10" onClick={() => remove(m)}>Eliminar</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
