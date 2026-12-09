import type { Summary } from '../api'
import { AmountEditor } from '../ui/AmountEditor'
import { useReadOnly } from '../ui/readOnly'
import { Section } from '../ui/Section'
import { formatCOP } from '../util'

const GOAL_WARNING = 'La meta es de este mes: cambiarla cambia su avance. Los demás meses y la meta de Plantillas no cambian.'

// How far the month gets toward the savings goal. The fixed Ahorro is already set aside; what is left of the Saldo
// can go to the goal too, so every peso spent in Otros gastos lowers the percent. All numbers come from the backend.
// onGoalChange, only given while the month is open, makes the goal editable here (it is the month's own goal).
export function AhorroPanel({ s, onGoalChange }: { s: Summary; onGoalChange?: (goal: number) => Promise<void> }) {
  const readOnly = useReadOnly()
  const editable = Boolean(onGoalChange) && !readOnly
  if (s.metaAhorro <= 0) {
    return (
      <Section title="Meta de ahorro" flow="save">
        <div className="flex flex-col gap-2 px-4 pb-4">
          <p className="text-zinc-600">Aún no defines una meta de ahorro.</p>
          {editable && onGoalChange && <AmountEditor key={s.metaAhorro} label="meta de ahorro" value={0} onSave={onGoalChange} warning={GOAL_WARNING} />}
        </div>
      </Section>
    )
  }
  const reached = s.ahorroPosible >= s.metaAhorro
  return (
    <Section title="Meta de ahorro" flow="save" total={`${s.porcentajeMeta}% de la meta`}>
      <div className="flex flex-col gap-3 px-4 pb-4">
        <div
          role="progressbar"
          aria-label="Avance hacia la meta"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, s.porcentajeMeta)}
          className="h-3 overflow-hidden rounded-full bg-save-container"
        >
          <div className="h-full rounded-full bg-save" style={{ width: `${Math.min(100, s.porcentajeMeta)}%` }} />
        </div>
        <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
          <dt className="text-zinc-600">Ahorro fijo (ya apartado)</dt>
          <dd className="text-right">{formatCOP(s.ahorroFijo)}</dd>
          <dt className="text-zinc-600">Saldo del mes</dt>
          <dd className={`text-right ${s.saldoMes < 0 ? 'text-neg' : ''}`}>{formatCOP(s.saldoMes)}</dd>
          <dt className="border-t border-save/30 pt-1 font-medium">Ahorro posible</dt>
          <dd className="border-t border-save/30 pt-1 text-right font-medium">{formatCOP(s.ahorroPosible)}</dd>
          <dt className="text-zinc-600">Meta</dt>
          <dd className="text-right">
            {editable && onGoalChange ? <AmountEditor key={s.metaAhorro} label="meta de ahorro" value={s.metaAhorro} onSave={onGoalChange} warning={GOAL_WARNING} /> : formatCOP(s.metaAhorro)}
          </dd>
        </dl>
        <p className={reached ? 'text-ok' : 'text-zinc-600'}>
          {reached
            ? `Con lo que llevas alcanzas la meta${s.ahorroPosible > s.metaAhorro ? ` y te sobran ${formatCOP(s.ahorroPosible - s.metaAhorro)}` : ''}.`
            : `Te faltan ${formatCOP(s.metaAhorro - s.ahorroPosible)} para la meta. Cuanto más gastes en otros gastos, menos llegas a ella.`}
        </p>
      </div>
    </Section>
  )
}
