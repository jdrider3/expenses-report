import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type Debt, type DebtInput, type DebtList } from '../api'
import { DebtDialog } from '../components/DebtDialog'
import { ProgressBar } from '../ui/ProgressBar'
import { btn, t } from '../ui/styles'
import { errorMessage, formatCOP } from '../util'

function DebtCard({ debt }: { debt: Debt }) {
  return (
    <li className="space-y-2 rounded-3xl bg-white/80 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-medium">
          <Link className="text-primary hover:underline" to={`/deudas/${debt.id}`}>{debt.name}</Link>
          {debt.entity && <span className="ml-2 text-sm font-normal text-zinc-500">{debt.entity}</span>}
        </h3>
        <span className="text-lg font-medium">{formatCOP(debt.balance)}</span>
      </div>
      <ProgressBar original={debt.originalAmount} balance={debt.balance} label={`Avance de ${debt.name}`} />
      {!debt.paid && (
        <p className="text-sm text-zinc-600">
          Cuota {formatCOP(debt.nextPayment)} · {debt.nextNumber} de {debt.totalCuotas} · próximo pago {debt.nextDate} · termina {debt.endDate}
        </p>
      )}
    </li>
  )
}

export default function DebtsPage() {
  const [list, setList] = useState<DebtList | null>(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => api.listDebts().then(setList).catch((e) => setError(errorMessage(e))), [])
  useEffect(() => { load() }, [load])

  const create = async (input: DebtInput) => {
    await api.createDebt(input)
    await load()
  }

  const open = list?.debts.filter((d) => !d.paid) ?? []
  const paid = list?.debts.filter((d) => d.paid) ?? []

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-medium">Deudas</h1>
        <button type="button" className={btn.filled} onClick={() => setAdding(true)}>Agregar deuda</button>
      </div>
      {error && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>}
      {!list && !error && <p className="text-zinc-500">Cargando…</p>}

      {list && (
        <>
          <section aria-label="Totales" className="space-y-3 rounded-3xl bg-primary-container p-5 text-primary">
            <dl className="flex flex-wrap gap-8">
              <div>
                <dt className="text-sm">Deuda total</dt>
                <dd className="text-3xl font-medium">{formatCOP(list.totalBalance)}</dd>
              </div>
              <div>
                <dt className="text-sm">Pago mensual total</dt>
                <dd className="text-3xl font-medium">{formatCOP(list.totalMonthly)}</dd>
              </div>
              <div>
                <dt className="text-sm">Monto original</dt>
                <dd className="text-xl font-medium">{formatCOP(list.totalOriginal)}</dd>
              </div>
            </dl>
            {list.totalOriginal > 0 && <ProgressBar original={list.totalOriginal} balance={list.totalBalance} label="Avance total" />}
          </section>

          {list.debts.length === 0 && <p className="text-zinc-500">Aún no tienes deudas registradas.</p>}
          {open.length > 0 && <ul className="space-y-3">{open.map((d) => <DebtCard key={d.id} debt={d} />)}</ul>}
          {paid.length > 0 && (
            <section className="space-y-3">
              <h2 className={t.title}>Pagadas</h2>
              <ul className="space-y-3">{paid.map((d) => <DebtCard key={d.id} debt={d} />)}</ul>
            </section>
          )}
        </>
      )}
      {adding && <DebtDialog title="Nueva deuda" onSubmit={create} onClose={() => setAdding(false)} />}
    </main>
  )
}
