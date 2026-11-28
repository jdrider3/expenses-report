import { useState } from 'react'
import { api, type Contribution, type Summary } from '../api'
import { formatCOP } from '../util'
import { PATHS, IconButton } from '../ui/icons'
import { MoneyInput } from '../ui/MoneyInput'
import { Section, TableWrap, Th } from '../ui/Section'
import { cell, t } from '../ui/styles'

function Row({ c, onChange }: { c: Contribution; onChange: () => void }) {
  const [amount, setAmount] = useState(c.amount)
  return (
    <tr className={t.tr}>
      <td className={t.td}>Aporte Quincena {c.quincena}</td>
      <td className={t.td}>
        <MoneyInput aria-label="Monto" className={`${cell} w-32 text-right`} value={amount} onChange={setAmount} />
      </td>
      <td className={`${t.td} text-right`}>
        {amount !== c.amount && (
          <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={async () => { await api.updateContribution(c.id, amount); onChange() }} />
        )}
      </td>
    </tr>
  )
}

export default function ContributionsCard({ contributions, summary, onChange }:
  { contributions: Contribution[]; summary: Summary; onChange: () => void }) {
  return (
    <Section title="Aportes quincenales (Fondo común)" total={formatCOP(summary.presupuestoFondo)}>
      <TableWrap>
        <table className={t.table}>
          <thead><tr><Th>Concepto</Th><Th right>Monto</Th><Th /></tr></thead>
          <tbody>
            {contributions.map((c) => <Row key={`${c.id}-${c.amount}`} c={c} onChange={onChange} />)}
          </tbody>
        </table>
      </TableWrap>
    </Section>
  )
}
