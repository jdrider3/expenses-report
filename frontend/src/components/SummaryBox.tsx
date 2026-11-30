import type { Summary } from '../api'
import { formatCOP } from '../util'

// ahorro: the month's savings (its starting amount, fixed at creation; never part of Saldo); goal 0 means no goal set.
export default function SummaryBox({ s, ahorro, meta }: { s: Summary; ahorro: number; meta: number }) {
  const pills: [string, number][] = [
    ['Ingresos esperados', s.ingresosEsperados],
    ['Gastos fijos', s.gastosFijos],
    ['Otros gastos', s.gastadoFondo],
  ]
  return (
    <section
      aria-label="Resumen del mes"
      className="mb-4 flex flex-col gap-4 rounded-3xl bg-gradient-to-br from-primary to-indigo-400 p-6 text-white lg:flex-row lg:items-center lg:justify-between"
    >
      <div>
        <div className="text-sm text-white/80">Saldo del mes</div>
        <div className={`text-4xl font-medium ${s.saldoMes < 0 ? 'text-red-200' : ''}`}>{formatCOP(s.saldoMes)}</div>
        <div className="mt-1 text-xs text-white/80">ingresos − gastos fijos − otros gastos</div>
      </div>
      <div className="flex flex-wrap gap-3">
        {pills.map(([label, v]) => (
          <div key={label} className="rounded-2xl bg-white/15 px-4 py-2">
            <div className="text-xs text-white/80">{label}</div>
            <div className="text-lg font-medium">{formatCOP(v)}</div>
          </div>
        ))}
        <div className="rounded-2xl bg-white/15 px-4 py-2">
          <div className="text-xs text-white/80">Ahorro</div>
          <div className="text-lg font-medium">{formatCOP(ahorro)}</div>
          {meta > 0 && <div className="text-xs text-white/80">meta {formatCOP(meta)}</div>}
        </div>
      </div>
    </section>
  )
}
