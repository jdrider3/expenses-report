import type { Summary } from '../api'
import { formatCOP } from '../util'

// The month's numbers as read-only lines. Everything comes from the backend Summary.
export function ReportLines({ summary: s }: { summary: Summary }) {
  const exceeded = s.disponibleFondo < 0
  const lines: [string, string][] = [
    ['Ingresos esperados', formatCOP(s.ingresosEsperados)],
    ['Ingresos recibidos', formatCOP(s.ingresosRecibidos)],
    ['Gastos fijos', formatCOP(s.gastosFijos)],
    ['Gastos fijos pagados', formatCOP(s.gastosPagados)],
    [`Gastos del día a día (presupuesto ${formatCOP(s.presupuestoFondo)})`, `${formatCOP(s.gastadoFondo)}${exceeded ? ' · Excedido' : ''}`],
  ]
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
      {lines.map(([label, value]) => (
        <div key={label} className="col-span-2 grid grid-cols-subgrid">
          <dt className="text-zinc-600">{label}</dt>
          <dd className="text-right">{value}</dd>
        </div>
      ))}
      <div className="col-span-2 grid grid-cols-subgrid border-t border-primary/30 pt-1 font-medium">
        <dt>Saldo final</dt>
        <dd className={`text-right ${s.saldoMes < 0 ? 'text-neg' : ''}`}>{formatCOP(s.saldoMes)}</dd>
      </div>
    </dl>
  )
}
