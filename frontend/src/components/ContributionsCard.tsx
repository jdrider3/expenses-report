import { useState } from 'react'
import { api, type Contribution, type Summary } from '../api'
import { formatCOP, toInt } from '../util'
import { Section, TableWrap, Th } from '../ui/Section'
import { btn, cell, t } from '../ui/styles'

function Row({ c, onChange }: { c: Contribution; onChange: () => void }) {
  const [amount, setAmount] = useState(c.amount)
  return (
    <tr className={t.tr}>
      <td className={t.td}>Aporte Quincena {c.quincena}</td>
      <td className={t.td}>
        <input aria-label="Monto" type="number" className={`${cell} text-right`} value={amount} onChange={(e) => setAmount(toInt(e.target.value))} />
      </td>
      <td className={`${t.td} text-right`}>
        {amount !== c.amount && (
          <button type="button" className={btn.tonal} onClick={async () => { await api.updateContribution(c.id, amount); onChange() }}>Guardar</button>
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
