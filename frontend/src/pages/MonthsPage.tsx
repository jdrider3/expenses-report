import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, type FundSettings, type Month } from '../api'
import { FundFields } from '../components/FundFields'
import { MONTH_NAMES, monthLabel } from '../util'
import { MoneyInput } from '../ui/MoneyInput'
import { btn, field, phoneBtn } from '../ui/styles'
import { useReadOnly } from '../ui/readOnly'
import { useBoardPath } from '../ui/useBoardPath'
import { useBusy } from '../ui/useBusy'
import { useConfirm } from '../ui/useConfirm'
import { useLayoutIsPhone } from '../ui/useIsPhone'
import { Coachmark } from '../ui/Coachmark'
import { STEP, useTour } from '../ui/tour'

export default function MonthsPage() {
  const nav = useNavigate()
  const boardPath = useBoardPath()
  const readOnly = useReadOnly()
  const now = new Date()
  const [months, setMonths] = useState<Month[]>([])
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [copyPrevious, setCopyPrevious] = useState(true)
  const [fund, setFund] = useState<FundSettings>({ frequency: 'Quincenal', aporte1: 0, aporte2: 0 })
  // null until the user types: the plantilla default shows meanwhile, and a late load never overwrites typing.
  const [savingsEdit, setSavingsEdit] = useState<number | null>(null)
  const [savingsDefault, setSavingsDefault] = useState(0)
  const savingsBase = savingsEdit ?? savingsDefault
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const { ask, dialog } = useConfirm()
  const tour = useTour()
  const [loaded, setLoaded] = useState(false)
  const phone = useLayoutIsPhone()
  // null until the button is used: the form is open while the current month is still to be created.
  const [creating, setCreating] = useState<boolean | null>(null)
  const hasCurrent = months.some((m) => m.year === now.getFullYear() && m.month === now.getMonth() + 1)
  const [listFailed, setListFailed] = useState(false)
  const formOpen = creating ?? (listFailed || (loaded && !hasCurrent))
  const showForm = !readOnly && (!phone || formOpen || tour.step === STEP.crearMes)

  const load = useCallback(() => api.listMonths().then((m) => { setMonths(m); setLoaded(true); setListFailed(false) }).catch((e) => { setError(e.message); setListFailed(true) }), [])
  useEffect(() => { load() }, [load])
  // A board with no months, for someone who never closed the first-run guide, starts with it.
  useEffect(() => { if (loaded && months.length === 0 && tour.shouldStart) tour.start() }, [loaded, months.length, tour.shouldStart, tour.start])
  // The plantilla holds the default budget for Gastos del día a día; the user can still adjust it per month.
  useEffect(() => { api.getFundSettings().then(setFund).catch((e) => setError(e.message)) }, [])
  // Same for the starting Ahorro of the month.
  useEffect(() => { api.getSavingsSettings().then((s) => setSavingsDefault(s.defaultBase)).catch((e) => setError(e.message)) }, [])

  const create = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    return run(async () => {
      try {
        const d = await api.createMonth(year, month, copyPrevious, fund, savingsBase)
        if (tour.step === STEP.crearMes) tour.go(STEP.mes)
        nav(boardPath(`/meses/${d.month.id}`))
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
    <main className={`mx-auto max-w-3xl space-y-4 ${phone ? 'p-3' : 'p-4 sm:p-6'}`}>
      <h1 className={phone ? 'text-xl font-medium' : 'text-2xl font-medium'}>Control de gastos e ingresos</h1>
      {error && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>}

      {!readOnly && phone && tour.step !== STEP.crearMes && (
        <button type="button" aria-expanded={formOpen} className={phoneBtn.outline} onClick={() => setCreating(!formOpen)}>
          {formOpen ? 'Ocultar el formulario' : 'Crear otro mes'}
        </button>
      )}
      {showForm && <section data-tour="crear-mes" className="rounded-3xl bg-white/80 p-4">
        <h2 className="mb-3 text-base font-medium text-primary">Crear mes</h2>
        <form onSubmit={create} onChange={() => setCreating(true)} className="flex flex-wrap items-end gap-4 max-md:flex-col max-md:items-stretch max-md:[&_input:not([type=checkbox])]:w-full max-md:[&_select]:w-full">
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
          <FundFields value={fund} onChange={setFund} />
          <div className="flex flex-col gap-1 text-xs text-zinc-500">
            <label htmlFor="ahorro-inicial">Ahorro fijo</label>
            <MoneyInput
              id="ahorro-inicial"
              aria-label="Ahorro fijo"
              className={`${field} w-40 text-right text-sm text-zinc-900`}
              value={savingsBase}
              onChange={setSavingsEdit}
            />
          </div>
          <button type="submit" disabled={busy} className={btn.filled}>Crear</button>
          <label className="flex basis-full items-start gap-2 max-md:basis-auto">
            <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={copyPrevious} onChange={(e) => setCopyPrevious(e.target.checked)} />
            <span>
              Copiar montos del mes anterior
              <span className="block text-xs text-zinc-500">Si lo desmarcas, se usan los montos del Plan Mensual. El presupuesto para Gastos del día a día y el ahorro fijo arrancan con el valor del Plan Mensual; el presupuesto queda fijo al crear el mes y el ahorro fijo se puede cambiar mientras esté abierto.</span>
            </span>
          </label>
        </form>
      </section>}

      <section className="rounded-3xl bg-white/80 p-2">
        <h2 className="px-3 pt-2 pb-2 text-base font-medium text-primary">Meses</h2>
        {months.length === 0 ? (
          <p className="px-3 pb-3 text-zinc-500">{readOnly ? 'Aún no hay meses.' : 'Aún no hay meses. Crea el primero arriba.'}</p>
        ) : (
          <ul className="space-y-1">
            {months.map((m) => (
              <li key={m.id} className="flex h-12 items-center justify-between rounded-full bg-primary-container/40 px-5 hover:bg-primary-container max-md:h-14 max-md:pr-2">
                <span className="flex items-center gap-3 max-md:flex-1 max-md:self-stretch">
                  <Link className="font-medium text-primary hover:underline max-md:flex max-md:self-stretch max-md:items-center max-md:flex-1" to={boardPath(`/meses/${m.id}`)}>{monthLabel(m.year, m.month)}</Link>
                  {m.closedAt && <span className="rounded-full bg-muted-container px-2 py-0.5 text-xs font-medium text-muted">Cerrado</span>}
                </span>
                {!readOnly && <button type="button" className={`${btn.danger} max-md:min-h-11`} onClick={() => remove(m)}>Eliminar</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {dialog}
      {tour.step === STEP.crearMes && (
        <Coachmark
          step={STEP.crearMes} target="crear-mes" title="Crea tu primer mes"
          onBack={() => tour.go(STEP.ahorro)} onSkip={() => { void tour.finish() }}
        >
          <p>Ya tienes tu Plan Mensual listo. Elige el año y el mes: el presupuesto y el ahorro fijo vienen de lo que acabas de configurar y puedes ajustarlos aquí. Cuando estés listo, pulsa <strong>Crear</strong>.</p>
        </Coachmark>
      )}
    </main>
  )
}
