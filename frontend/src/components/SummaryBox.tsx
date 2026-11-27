import type { Summary } from '../api'
import { formatCOP } from '../util'

export default function SummaryBox({ s }: { s: Summary }) {
  const rows: [string, number][] = [
    ['Ingresos esperados', s.ingresosEsperados],
    ['Ingresos recibidos', s.ingresosRecibidos],
    ['Gastos fijos', s.gastosFijos],
    ['  de los cuales pagados', s.gastosPagados],
    ['  de los cuales pendientes', s.gastosPendientes],
    ['Aporte fondo común', s.presupuestoFondo],
    ['Saldo del mes (ingresos − gastos fijos − aporte fondo)', s.saldoMes],
  ]
  return (
    <section>
      <h2>Resumen del mes</h2>
      <table border={1} cellPadding={4}>
        <tbody>
          {rows.map(([label, v]) => (
            <tr key={label}><td style={{ whiteSpace: 'pre' }}>{label}</td><td align="right">{formatCOP(v)}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
