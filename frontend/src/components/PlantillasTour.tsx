import type { FundSettings, SavingsSettings } from '../api'
import { Coachmark } from '../ui/Coachmark'
import { EntryForm, type EntryValues } from '../ui/EntryForm'
import { MoneyInput } from '../ui/MoneyInput'
import { btn, field } from '../ui/styles'
import { LAST_PLANTILLAS_STEP, MONTHS_STEP, useTour } from '../ui/tour'
import { FundFields } from './FundFields'

interface Props {
  step: number
  incomes: number
  fixed: number
  fund: FundSettings | null
  onFund: (next: FundSettings) => void
  fundSaved: boolean
  fundBusy: boolean
  onSaveFund: () => void
  savings: SavingsSettings | null
  onSavings: (next: SavingsSettings) => void
  savingsSaved: boolean
  savingsBusy: boolean
  onSaveSavings: () => void
  onAddIncome: (v: EntryValues) => Promise<void>
  onAddFixed: (v: EntryValues) => Promise<void>
}

const counted = (n: number, one: string, many: string) => (n === 1 ? `Llevas 1 ${one}.` : `Llevas ${n} ${many}.`)

// Steps 0-3 of the first-run guide, over the Recurrentes page. Each one has a form that saves for real, so what the
// person adds shows in the table behind it, and Siguiente waits until there is something there.
export function PlantillasTour(p: Props) {
  const tour = useTour()
  const { step } = p
  const next = () => tour.go(step + 1)
  const back = step > 0 ? () => tour.go(step - 1) : undefined
  const common = { step, onBack: back, onSkip: () => { void tour.finish() } }

  if (step === 0) {
    return (
      <Coachmark {...common} target="ingresos" title="Tus ingresos" onNext={next} nextDisabled={p.incomes === 0} nextHint="Agrega al menos un ingreso para continuar.">
        <p>Empieza por lo que entra cada mes: salario, arriendos, lo que recibas. Se copia a cada mes nuevo.</p>
        <EntryForm nameLabel="Fuente" submitLabel="Agregar ingreso" clearOnSave onSubmit={p.onAddIncome} />
        {p.incomes > 0 && <p className="mt-2 text-xs text-ok">{counted(p.incomes, 'ingreso', 'ingresos')}</p>}
      </Coachmark>
    )
  }
  if (step === 1) {
    return (
      <Coachmark {...common} target="fijos" title="Tus gastos fijos" onNext={next} nextDisabled={p.fixed === 0} nextHint="Agrega al menos un gasto fijo para continuar.">
        <p>Lo que pagas todos los meses: arriendo, servicios, internet. Ponles el día en que vencen.</p>
        <EntryForm nameLabel="Concepto" withCategory withDueDay submitLabel="Agregar gasto fijo" clearOnSave onSubmit={p.onAddFixed} />
        {p.fixed > 0 && <p className="mt-2 text-xs text-ok">{counted(p.fixed, 'gasto fijo', 'gastos fijos')}</p>}
      </Coachmark>
    )
  }
  const fundReady = p.fundSaved || (!!p.fund && (p.fund.aporte1 > 0 || p.fund.aporte2 > 0))
  if (step === 2) {
    return (
      <Coachmark {...common} target="presupuesto" title="Presupuesto para Otros gastos" onNext={next} nextDisabled={!fundReady} nextHint="Guarda el presupuesto para continuar (puede ser 0).">
        <p>Cuánto separas para los gastos del día a día: mercado, salidas, imprevistos. Quincenal o mensual.</p>
        {p.fund && (
          <form
            className="mt-3 flex flex-wrap items-end gap-3"
            onSubmit={(e) => { e.preventDefault(); p.onSaveFund() }}
          >
            <FundFields value={p.fund} onChange={p.onFund} />
            <button type="submit" disabled={p.fundBusy} className={btn.filled}>Guardar presupuesto</button>
          </form>
        )}
        {p.fundSaved && <p className="mt-2 text-xs text-ok">Presupuesto guardado.</p>}
      </Coachmark>
    )
  }
  const savingsReady = p.savingsSaved || (!!p.savings && (p.savings.defaultBase > 0 || p.savings.goal > 0))
  return (
    <Coachmark
      {...common} target="ahorro" title="Tu ahorro"
      onNext={() => tour.go(step === LAST_PLANTILLAS_STEP ? MONTHS_STEP : step + 1)} nextLabel="Crear mi primer mes"
      nextDisabled={!savingsReady} nextHint="Guarda el ahorro para continuar (0 si no ahorras)."
    >
      <p>Cuánto quieres apartar cada mes y tu meta. Tiene un tope: lo que queda de los ingresos después de los gastos fijos y del presupuesto.</p>
      {p.savings && (
        <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); p.onSaveSavings() }}>
          <div className="flex flex-col gap-1 text-xs text-zinc-500">
            <label htmlFor="tour-ahorro">Ahorro fijo por defecto</label>
            <MoneyInput id="tour-ahorro" aria-label="Ahorro fijo (guía)" className={`${field} w-40 text-right text-sm text-zinc-900`} value={p.savings.defaultBase} onChange={(defaultBase) => p.onSavings({ ...p.savings as SavingsSettings, defaultBase })} />
          </div>
          <div className="flex flex-col gap-1 text-xs text-zinc-500">
            <label htmlFor="tour-meta">Meta de ahorro</label>
            <MoneyInput id="tour-meta" aria-label="Meta de ahorro (guía)" className={`${field} w-40 text-right text-sm text-zinc-900`} value={p.savings.goal} onChange={(goal) => p.onSavings({ ...p.savings as SavingsSettings, goal })} />
          </div>
          <button type="submit" disabled={p.savingsBusy} className={btn.filled}>Guardar ahorro</button>
        </form>
      )}
      {p.savingsSaved && <p className="mt-2 text-xs text-ok">Ahorro guardado.</p>}
    </Coachmark>
  )
}
