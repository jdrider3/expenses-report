import type { Summary } from '../api'
import { Section } from '../ui/Section'
import { formatCOP } from '../util'

// How far the month gets toward the savings goal. The fixed Ahorro is already set aside; what is left of the Saldo
// can go to the goal too, so every peso spent in Otros gastos lowers the percent. All numbers come from the backend.
export function AhorroPanel({ s }: { s: Summary }) {
  if (s.metaAhorro <= 0) {
    return (
      <Section title="Meta de ahorro" flow="save">
        <p className="px-4 pb-4 text-zinc-600">Aún no defines una meta de ahorro. Puedes hacerlo en Plantillas.</p>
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
          <dd className="text-right">{formatCOP(s.metaAhorro)}</dd>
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
