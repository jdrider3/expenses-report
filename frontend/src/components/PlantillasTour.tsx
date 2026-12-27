import type { ReactNode } from 'react'
import type { FundSettings, SavingsSettings } from '../api'
import { Coachmark } from '../ui/Coachmark'
import { EntryForm, type EntryValues } from '../ui/EntryForm'
import { MoneyInput } from '../ui/MoneyInput'
import { btn, field } from '../ui/styles'
import { STEP, useTour } from '../ui/tour'
import { FundFields } from './FundFields'

/** A setting the guide asks for: the value being edited, and what saving it looks like. */
interface Setting<T> {
  value: T | null
  onChange: (next: T) => void
  saved: boolean
  busy: boolean
  onSave: () => void
}

interface Props {
  step: number
  incomes: number
  fixed: number
  fund: Setting<FundSettings>
  savings: Setting<SavingsSettings>
  onAddIncome: (v: EntryValues) => Promise<void>
  onAddFixed: (v: EntryValues) => Promise<void>
}

const counted = (n: number, one: string, many: string) => (n === 1 ? `Llevas 1 ${one}.` : `Llevas ${n} ${many}.`)

// The small form of the presupuesto and ahorro steps: its fields and one save button.
function SettingForm({ setting, submitLabel, children }: { setting: Pick<Setting<never>, 'busy' | 'onSave'>; submitLabel: string; children: ReactNode }) {
  return (
    <form className="mt-3 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setting.onSave() }}>
      {children}
      <button type="submit" disabled={setting.busy} className={btn.filled}>{submitLabel}</button>
    </form>
  )
}

function AmountField({ id, label, ariaLabel, value, onChange }: { id: string; label: string; ariaLabel: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex flex-col gap-1 text-xs text-zinc-500">
      <label htmlFor={id}>{label}</label>
      <MoneyInput id={id} aria-label={ariaLabel} className={`${field} w-40 text-right text-sm text-zinc-900`} value={value} onChange={onChange} />
    </div>
  )
}

// Steps 0-3 of the first-run guide, over the Plan Mensual page. Each one has a form that saves for real, so what the
// person adds shows in the table behind it, and Siguiente waits until there is something there.
export function PlantillasTour(p: Props) {
  const tour = useTour()
  const { step } = p
  const frame = { step, onBack: step > 0 ? () => tour.go(step - 1) : undefined, onSkip: () => { void tour.finish() }, onNext: () => tour.go(step + 1) }

  if (step === STEP.ingresos) {
    return (
      <Coachmark {...frame} target="ingresos" title="Tus ingresos" nextDisabled={p.incomes === 0} nextHint="Agrega al menos un ingreso para continuar.">
        <p>Empieza por lo que entra cada mes: salario, arriendos, lo que recibas. Se copia a cada mes nuevo.</p>
        <EntryForm nameLabel="Fuente" submitLabel="Agregar ingreso" clearOnSave onSubmit={p.onAddIncome} />
        {p.incomes > 0 && <p className="mt-2 text-xs text-ok">{counted(p.incomes, 'ingreso', 'ingresos')}</p>}
      </Coachmark>
    )
  }
  if (step === STEP.fijos) {
    return (
      <Coachmark {...frame} target="fijos" title="Tus gastos fijos" nextDisabled={p.fixed === 0} nextHint="Agrega al menos un gasto fijo para continuar.">
        <p>Lo que pagas todos los meses: arriendo, servicios, internet. Ponles el día en que vencen.</p>
        <p className="mt-2">Las cuotas de tus deudas no se agregan aquí: al registrarlas en Deudas aparecen solas como gasto en este plan y en cada mes.</p>
        <EntryForm nameLabel="Concepto" withCategory withDueDay submitLabel="Agregar gasto fijo" clearOnSave onSubmit={p.onAddFixed} />
        {p.fixed > 0 && <p className="mt-2 text-xs text-ok">{counted(p.fixed, 'gasto fijo', 'gastos fijos')}</p>}
      </Coachmark>
    )
  }
  if (step === STEP.presupuesto) {
    const { value: fund, saved } = p.fund
    const ready = saved || (!!fund && (fund.aporte1 > 0 || fund.aporte2 > 0))
    return (
      <Coachmark {...frame} target="presupuesto" title="Presupuesto para Gastos del día a día" nextDisabled={!ready} nextHint="Guarda el presupuesto para continuar (puede ser 0).">
        <p>Cuánto separas para los gastos del día a día: mercado, salidas, imprevistos. Quincenal o mensual.</p>
        {fund && (
          <SettingForm setting={p.fund} submitLabel="Guardar presupuesto">
            <FundFields value={fund} onChange={p.fund.onChange} />
          </SettingForm>
        )}
        {saved && <p className="mt-2 text-xs text-ok">Presupuesto guardado.</p>}
      </Coachmark>
    )
  }
  const { value: savings, saved } = p.savings
  const ready = saved || (!!savings && (savings.defaultBase > 0 || savings.goal > 0))
  return (
    <Coachmark {...frame} target="ahorro" title="Tu ahorro" nextLabel="Crear mi primer mes" nextDisabled={!ready} nextHint="Guarda el ahorro para continuar (0 si no ahorras).">
      <p>Cuánto quieres apartar cada mes y tu meta. Tiene un tope: lo que queda de los ingresos después de los gastos fijos y del presupuesto.</p>
      {savings && (
        <SettingForm setting={p.savings} submitLabel="Guardar ahorro">
          <AmountField id="tour-ahorro" label="Ahorro fijo por defecto" ariaLabel="Ahorro fijo (guía)" value={savings.defaultBase} onChange={(defaultBase) => p.savings.onChange({ ...savings, defaultBase })} />
          <AmountField id="tour-meta" label="Meta de ahorro" ariaLabel="Meta de ahorro (guía)" value={savings.goal} onChange={(goal) => p.savings.onChange({ ...savings, goal })} />
        </SettingForm>
      )}
      {saved && <p className="mt-2 text-xs text-ok">Ahorro guardado.</p>}
    </Coachmark>
  )
}
