import type { Summary } from '../api'
import { AmountEditor } from '../ui/AmountEditor'
import { goalColor } from '../ui/goalColor'
import { useReadOnly } from '../ui/readOnly'
import { Section } from '../ui/Section'
import { formatCOP } from '../util'

export const savingsWarning = (max: number) =>
  `El ahorro fijo se descuenta del saldo de este mes: cambiarlo cambia el saldo y el avance hacia la meta. No puede superar ${formatCOP(max)}, lo que queda de los ingresos tras los gastos fijos y el presupuesto de Gastos del día a día.`
export const GOAL_WARNING = 'La meta es de este mes: cambiarla cambia su avance. Los demás meses y la meta del Plan Mensual no cambian.'

export function goalGap(s: Summary) {
  const spare = s.ahorroPosible - s.metaAhorro
  if (spare < 0) return `Te faltan ${formatCOP(-spare)} para la meta.`
  return `Con lo que llevas alcanzas la meta${spare > 0 ? ` y te sobran ${formatCOP(spare)}` : ''}.`
}

// How far the month gets toward the savings goal. The fixed Ahorro is already set aside; what is left of the Saldo
// can go to the goal too, so every peso spent in Gastos del día a día lowers the percent. All numbers come from the backend.
// onSavingsChange and onGoalChange, only given while the month is open, make the fixed Ahorro and the goal editable here
// (both are the month's own); behind a padlock, because they are not meant to change casually.
export function AhorroPanel({ s, onSavingsChange, onGoalChange }: {
  s: Summary
  onSavingsChange?: (amount: number) => Promise<void>
  onGoalChange?: (amount: number) => Promise<void>
}) {
  const readOnly = useReadOnly()
  // The amount planned is what is edited; what shows is what is actually set aside, which is less when the Saldo ran out.
  const fixed = onSavingsChange
    ? <AmountEditor key={s.ahorroPlaneado} label="ahorro fijo" value={s.ahorroPlaneado} display={s.ahorroFijo} onSave={onSavingsChange} warning={savingsWarning(s.ahorroMaximo)} />
    : formatCOP(s.ahorroFijo)
  const lowered = s.ahorroPlaneado > s.ahorroFijo
  const loweredNote = lowered && (
    <p className="text-warn">El ahorro fijo bajó de {formatCOP(s.ahorroPlaneado)} a {formatCOP(s.ahorroFijo)} para cubrir los gastos.</p>
  )

  if (s.metaAhorro <= 0) {
    return (
      <Section title="Meta de ahorro" flow="save">
        <div className="flex flex-col gap-3 px-4 pb-4">
          <p className="text-zinc-600">Aún no defines una meta de ahorro.</p>
          <dl className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 text-sm">
            <dt className="text-zinc-600">Ahorro fijo</dt>
            <dd className="text-right">{fixed}</dd>
            {onGoalChange && !readOnly && (
              <>
                <dt className="text-zinc-600">Meta</dt>
                <dd className="text-right">
                  <AmountEditor key={s.metaAhorro} label="meta de ahorro" value={0} onSave={onGoalChange} warning={GOAL_WARNING} />
                </dd>
              </>
            )}
          </dl>
          {loweredNote}
        </div>
      </Section>
    )
  }
  const reached = s.ahorroPosible >= s.metaAhorro
  const color = goalColor(s.porcentajeMeta)
  return (
    <Section title="Meta de ahorro" flow="save" total={`${s.porcentajeMeta}% de la meta`} totalColor={color}>
      <div className="flex flex-col gap-3 px-4 pb-4">
        <div
          role="progressbar"
          aria-label="Avance hacia la meta"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, s.porcentajeMeta)}
          className="h-3 overflow-hidden rounded-full bg-save-container"
        >
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, s.porcentajeMeta)}%`, backgroundColor: color }} />
        </div>
        <dl className="grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 text-sm">
          <dt className="text-zinc-600">Ahorro fijo</dt>
          <dd className="text-right">{fixed}</dd>
          <dt className="text-zinc-600">Saldo del mes</dt>
          <dd className={`text-right ${s.saldoMes < 0 ? 'text-neg' : ''}`}>{formatCOP(s.saldoMes)}</dd>
          <dt className="border-t border-save/30 pt-1 font-medium">Ahorro posible</dt>
          <dd className="border-t border-save/30 pt-1 text-right font-medium">{formatCOP(s.ahorroPosible)}</dd>
          <dt className="text-zinc-600">Meta</dt>
          <dd className="text-right">
            {onGoalChange
              ? <AmountEditor key={s.metaAhorro} label="meta de ahorro" value={s.metaAhorro} onSave={onGoalChange} warning={GOAL_WARNING} />
              : formatCOP(s.metaAhorro)}
          </dd>
        </dl>
        {loweredNote}
        <p className={reached ? 'font-medium' : 'text-zinc-600'} style={reached ? { color } : undefined}>
          {goalGap(s)}{!reached && ' Cuanto más gastes en el día a día, menos llegas a ella.'}
        </p>
      </div>
    </Section>
  )
}
