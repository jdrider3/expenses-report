import type { Contribution, Summary } from '../api'
import { formatCOP } from '../util'
import { Section, TableWrap, Th } from '../ui/Section'
import { t } from '../ui/styles'

// Information only: the aportes (the budget for Otros gastos) are fixed when the month is created and never edited.
// Violet tone (instead of the primary indigo) so it reads as different from the editable cards.
const ROW =
  '[&>td]:bg-white/70 [&>td:first-child]:rounded-l-full [&>td:last-child]:rounded-r-full'

export default function ContributionsCard({ contributions, summary }:
  { contributions: Contribution[]; summary: Summary }) {
  return (
    <Section title="Presupuesto para Otros gastos" total={formatCOP(summary.presupuestoFondo)} className="bg-violet-100/80!">
      <p className="px-4 pb-1 text-xs text-violet-900/70">Presupuesto disponible para Otros gastos. Definido al crear el mes; no cambia.</p>
      <TableWrap>
        <table className={t.table}>
          <thead><tr><Th>Concepto</Th><Th right>Monto</Th></tr></thead>
          <tbody>
            {contributions.map((c) => (
              <tr key={c.id} className={ROW}>
                <td className={t.td}>{contributions.length === 1 ? 'Aporte mensual' : `Aporte Quincena ${c.quincena}`}</td>
                <td className={`${t.td} text-right font-medium`}>{formatCOP(c.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
    </Section>
  )
}
