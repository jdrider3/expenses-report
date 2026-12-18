import { useCallback, useEffect, useState } from 'react'
import { api, type DebtInput, type DebtList } from '../api'
import { DebtDialog } from '../components/DebtDialog'
import { EntityPanel } from '../components/EntityPanel'
import { groupByEntity } from '../ui/entities'
import { useReadOnly } from '../ui/readOnly'
import { btn, t } from '../ui/styles'
import { useIsPhone } from '../ui/useIsPhone'
import { errorMessage, formatCOP } from '../util'

export default function DebtsPage() {
  const [list, setList] = useState<DebtList | null>(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const readOnly = useReadOnly()
  const phone = useIsPhone()

  const load = useCallback(() => api.listDebts().then(setList).catch((e) => setError(errorMessage(e))), [])
  useEffect(() => { load() }, [load])

  const create = async (input: DebtInput) => {
    await api.createDebt(input)
    await load()
  }

  const open = list?.debts.filter((d) => !d.paid) ?? []
  const paid = list?.debts.filter((d) => d.paid) ?? []

  return (
    <main className={`mx-auto max-w-3xl space-y-4 ${phone ? 'p-3 pb-24' : 'p-4 sm:p-6'}`}>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-medium">Deudas</h1>
        {!readOnly && !phone && <button type="button" className={btn.filled} onClick={() => setAdding(true)}>Agregar deuda</button>}
      </div>
      {!readOnly && phone && (
        <button type="button" aria-label="Agregar deuda" onClick={() => setAdding(true)}
          className="fixed right-4 bottom-[5.5rem] z-10 min-h-14 rounded-2xl bg-primary-dark px-5 font-medium text-white shadow-lg">
          + Deuda
        </button>
      )}
      {error && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>}
      {!list && !error && <p className="text-zinc-500">Cargando…</p>}

      {list && (
        <>
          <section aria-label="Totales" className="rounded-3xl bg-primary-container px-5 py-4 text-primary">
            <dl className="grid w-fit grid-cols-[auto_auto] items-baseline gap-x-6 gap-y-1">
              <dt className="text-sm">Deuda total</dt>
              <dd className="text-xl font-medium">{formatCOP(list.totalBalance)}</dd>
              <dt className="text-sm">Pago mensual total</dt>
              <dd className="text-xl font-medium">{formatCOP(list.totalMonthly)}</dd>
            </dl>
          </section>

          {list.debts.length === 0 && <p className="text-zinc-500">{readOnly ? 'Aún no hay deudas registradas.' : 'Aún no tienes deudas registradas.'}</p>}
          {groupByEntity(open).map((g) => <EntityPanel key={g.key} group={g} />)}
          {paid.length > 0 && (
            <section className="space-y-3">
              <h2 className={t.title}>Pagadas</h2>
              {groupByEntity(paid).map((g) => <EntityPanel key={g.key} group={g} />)}
            </section>
          )}
        </>
      )}
      {adding && <DebtDialog title="Nueva deuda" onSubmit={create} onClose={() => setAdding(false)} />}
    </main>
  )
}
