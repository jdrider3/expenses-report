import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, type MonthDetail } from '../api'
import { localDate, monthLabel } from '../util'
import SummaryBox from '../components/SummaryBox'
import { AhorroPanel } from '../components/AhorroPanel'
import FixedExpensesTable from '../components/FixedExpensesTable'
import IncomesTable from '../components/IncomesTable'
import ContributionsCard from '../components/ContributionsCard'
import OtherExpensesTable from '../components/OtherExpensesTable'
import { CloseMonthDialog } from '../components/CloseMonthDialog'
import { CloseReportView } from '../components/CloseReportView'
import { type MonthTab, PhoneMonth } from '../components/phone/PhoneMonth'
import type { SavingsChanges } from '../components/phone/SavingsTab'
import { useReadOnly } from '../ui/readOnly'
import { Section } from '../ui/Section'
import { btn } from '../ui/styles'
import { useBoardPath } from '../ui/useBoardPath'
import { useBusy } from '../ui/useBusy'
import { useCrumb } from '../ui/crumb'
import { useLayoutIsPhone } from '../ui/useIsPhone'
import { Coachmark } from '../ui/Coachmark'
import { STEP, useTour } from '../ui/tour'

export default function MonthPage() {
  const id = Number(useParams().id)
  return <Month key={id} id={id} />
}

function Month({ id }: { id: number }) {
  const tour = useTour()
  const [d, setD] = useState<MonthDetail | null>(null)
  const [error, setError] = useState('')
  const [closing, setClosing] = useState(false)
  const [actionError, setActionError] = useState('')
  const [busy, run] = useBusy()
  const boardPath = useBoardPath()
  const readOnly = useReadOnly()
  const phone = useLayoutIsPhone()
  const [tab, setTab] = useState<MonthTab>()

  useCrumb(d ? monthLabel(d.month.year, d.month.month) : '')

  const load = useCallback(
    () => api.getMonth(id).then(setD).catch((e) => setError(e.message)),
    [id],
  )
  useEffect(() => { load() }, [load])

  if (error) {
    return (
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>
        <Link to={boardPath('/')} className="mt-3 inline-block text-primary hover:underline">Volver</Link>
      </main>
    )
  }
  if (!d) return <main className="p-6 text-zinc-500">Cargando…</main>

  const closed = Boolean(d.month.closedAt)
  // The fixed Ahorro and the goal are the month's own and can be changed until it is closed.
  const saveSavings = async (changes: { savingsBase?: number; savingsGoal?: number }) => {
    setActionError('')
    try {
      setD(await api.setSavings(id, changes))
    } catch (err) {
      setActionError((err as Error).message)
    }
  }
  const reopen = () => {
    setActionError('')
    return run(async () => {
      try {
        setD(await api.reopenMonth(id))
      } catch (err) {
        setActionError((err as Error).message)
      }
    })
  }

  const overlays = (
    <>
      {tour.step === STEP.mes && (
        <Coachmark step={STEP.mes} target="mes" title="Así llevas tu mes" onNext={() => { void tour.finish() }} nextLabel="Entendido" onSkip={() => { void tour.finish() }}>
          <p>Aquí ves tu saldo y tu ahorro. Marca los gastos fijos como pagados cuando los pagues y agrega tus gastos del día en <strong>{phone ? 'Día a día' : 'Gastos del día a día'}</strong>. Las cuotas de tus deudas aparecen solas en los gastos fijos: marcarlas como pagadas también registra el pago en Deudas.</p>
        </Coachmark>
      )}
      {closing && (
        <CloseMonthDialog month={d} onCancel={() => setClosing(false)} onClosed={(next) => { setD(next); setClosing(false) }} />
      )}
    </>
  )

  if (phone) {
    // Failures are shown by the sheet that asked.
    const saveOnPhone = async (changes: SavingsChanges) => { setD(await api.setSavings(id, changes)) }
    return (
      <>
        <PhoneMonth month={d} busy={busy} error={actionError} onReload={load} onSavings={saveOnPhone}
          onCloseMonth={() => setClosing(true)} onReopen={reopen} savedTab={tab} onTab={setTab} />
        {overlays}
      </>
    )
  }

  return (
    <main className="mx-auto max-w-[1400px] p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-medium">{monthLabel(d.month.year, d.month.month)}</h1>
        {!closed && !readOnly && <button type="button" className={btn.filled} onClick={() => setClosing(true)}>Cerrar mes</button>}
      </div>
      {closed && (
        <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted-container px-4 py-3">
          <span>Mes cerrado el {localDate(d.month.closedAt ?? '')}. Está en modo lectura.</span>
          {!readOnly && <button type="button" disabled={busy} className={btn.tonal} onClick={reopen}>Reabrir mes</button>}
        </div>
      )}
      {actionError && <p role="alert" className="mb-4 rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {actionError}</p>}
      <div data-tour="mes"><SummaryBox s={d.summary} /></div>
      <div className="mb-4"><AhorroPanel
          s={d.summary}
          onSavingsChange={closed ? undefined : (savingsBase) => saveSavings({ savingsBase })}
          onGoalChange={closed ? undefined : (savingsGoal) => saveSavings({ savingsGoal })}
        /></div>
      {d.report && (
        <div className="mb-4">
          <Section title="Reporte de cierre"><CloseReportView report={d.report} /></Section>
        </div>
      )}
      {/* A closed month is read-only: the fieldset disables every control inside (the API refuses edits too). */}
      <fieldset disabled={closed} className="m-0 min-w-0 border-0 p-0">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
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
          <ContributionsCard contributions={d.contributions} summary={d.summary} />
        </div>
        <OtherExpensesTable className="xl:col-span-12" monthId={id} year={d.month.year} month={d.month.month} rows={d.variable} summary={d.summary} onChange={load} />
      </div>
      </fieldset>
      {overlays}
    </main>
  )
}
