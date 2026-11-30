import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, type Month } from '../api'
import { MONTH_NAMES, monthLabel } from '../util'
import { MoneyInput } from '../ui/MoneyInput'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { useConfirm } from '../ui/useConfirm'

export default function MonthsPage() {
  const nav = useNavigate()
  const now = new Date()
  const [months, setMonths] = useState<Month[]>([])
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [copyPrevious, setCopyPrevious] = useState(true)
  const [aportes, setAportes] = useState<[number, number]>([0, 0])
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const { ask, dialog } = useConfirm()

  const load = useCallback(() => api.listMonths().then(setMonths).catch((e) => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  const create = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    return run(async () => {
      try {
        const d = await api.createMonth(year, month, copyPrevious, aportes)
        nav(`/meses/${d.month.id}`)
      } catch (err) {
        setError((err as Error).message)
      }
    })
  }

  const remove = async (m: Month) => {
    if (!(await ask(`¿Eliminar ${monthLabel(m.year, m.month)} y todos sus datos?`))) return
    await api.deleteMonth(m.id)
    load()
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <h1 className="text-2xl font-medium">Control de gastos e ingresos</h1>
      {error && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>}

      <section className="rounded-3xl bg-white/80 p-4">
        <h2 className="mb-3 text-base font-medium text-primary">Crear mes</h2>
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
          {([0, 1] as const).map((i) => (
            <div key={i} className="flex flex-col gap-1 text-xs text-zinc-500">
              <label htmlFor={`aporte-${i + 1}`}>Aporte quincena {i + 1}</label>
              <MoneyInput
                id={`aporte-${i + 1}`}
                aria-label={`Aporte quincena ${i + 1}`}
                className={`${field} w-40 text-right text-sm text-zinc-900`}
                value={aportes[i]}
                onChange={(v) => setAportes((a) => (i === 0 ? [v, a[1]] : [a[0], v]))}
              />
            </div>
          ))}
          <button type="submit" disabled={busy} className={btn.filled}>Crear</button>
          <label className="flex basis-full items-start gap-2">
            <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={copyPrevious} onChange={(e) => setCopyPrevious(e.target.checked)} />
            <span>
              Copiar montos del mes anterior
              <span className="block text-xs text-zinc-500">Si lo desmarcas, se usan los montos de las plantillas. Los aportes quincenales siempre son los que escribas aquí.</span>
            </span>
          </label>
        </form>
      </section>

      <section className="rounded-3xl bg-white/80 p-2">
        <h2 className="px-3 pt-2 pb-2 text-base font-medium text-primary">Meses</h2>
        {months.length === 0 ? (
          <p className="px-3 pb-3 text-zinc-500">Aún no hay meses. Crea el primero arriba.</p>
        ) : (
          <ul className="space-y-1">
            {months.map((m) => (
              <li key={m.id} className="flex h-12 items-center justify-between rounded-full bg-primary-container/40 px-5 hover:bg-primary-container">
                <Link className="font-medium text-primary hover:underline" to={`/meses/${m.id}`}>{monthLabel(m.year, m.month)}</Link>
                <button type="button" className={btn.danger} onClick={() => remove(m)}>Eliminar</button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {dialog}
    </main>
  )
}
