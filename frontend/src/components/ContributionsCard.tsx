import type { Contribution, Summary } from '../api'
import { formatCOP, formatSigned, fundLevel } from '../util'
import { LEVEL_BAR, LEVEL_TEXT } from '../ui/fundLevel'
import { Section, TableWrap, Th } from '../ui/Section'
import { t } from '../ui/styles'

// Information only: the aportes (the budget for Gastos del día a día) are fixed when the month is created and never edited,
// and they do not enter the Saldo. Dashed neutral card so it reads as different from the real balances.
const ROW =
  '[&>td]:bg-white/70 [&>td:first-child]:rounded-l-full [&>td:last-child]:rounded-r-full'

export default function ContributionsCard({ contributions, summary }:
  { contributions: Contribution[]; summary: Summary }) {
  const level = fundLevel(summary.disponibleFondo, summary.presupuestoFondo)
  const percent = summary.presupuestoFondo > 0
    ? Math.min(100, Math.max(0, Math.round((summary.disponibleFondo / summary.presupuestoFondo) * 100)))
    : 0
  return (
    <Section title="Presupuesto para Gastos del día a día" total={formatCOP(summary.presupuestoFondo)} className="border-2 border-dashed border-zinc-300 bg-zinc-50/60!">
      <p className="px-4 pb-1 text-xs text-muted">
        <span className="mr-2 rounded-full bg-muted-container px-2 py-0.5 font-medium">Informativo</span>
        Presupuesto disponible para Gastos del día a día. Definido al crear el mes; no cambia.
      </p>
      <div className="px-4 pb-2">
        <div className="flex justify-between text-xs">
          <span>Disponible</span>
          <span className={`font-medium ${LEVEL_TEXT[level]}`}>{formatSigned(summary.disponibleFondo)}</span>
        </div>
        <div
          role="progressbar"
          aria-label="Presupuesto disponible"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          className="mt-1 h-2 overflow-hidden rounded-full bg-muted-container"
        >
          <div className={`h-full ${LEVEL_BAR[level]}`} style={{ width: `${percent}%` }} />
        </div>
      </div>
      <TableWrap>
        <table className={t.table}>
          <thead><tr><Th>Concepto</Th><Th right>Monto</Th></tr></thead>
          <tbody>
            {contributions.map((c) => (
              <tr key={c.id} className={ROW}>
                <td className={t.td}>{contributions.length === 1 ? 'Presupuesto' : `Presupuesto quincena ${c.quincena}`}</td>
                <td className={`${t.td} text-right font-medium`}>{formatCOP(c.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
    </Section>
  )
}
