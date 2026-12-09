import { useState } from 'react'
import type { Summary } from '../api'
import { FLOW, type Flow } from '../ui/Section'
import { MoneyInput } from '../ui/MoneyInput'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { formatCOP } from '../util'

const SIGN = { in: '+', out: '−', save: '' } as const

function Pill({ flow, label, children }: { flow: Flow; label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-white px-4 py-2 text-zinc-900">
      <div className={`flex items-center gap-1 text-xs font-medium ${FLOW[flow].text}`}>
        <span aria-hidden="true">{FLOW[flow].glyph}</span>
        {label}
      </div>
      <div className="text-lg font-medium">{children}</div>
    </div>
  )
}

// The fixed Ahorro is edited right here while the month is open (onSave given); otherwise it is just shown.
function AhorroFijo({ value, onSave }: { value: number; onSave?: (amount: number) => Promise<void> }) {
  const [draft, setDraft] = useState(value)
  const [busy, run] = useBusy()
  if (!onSave) return <>{formatCOP(value)}</>
  return (
    <span className="flex items-center gap-2">
      <MoneyInput aria-label="Ahorro fijo" className={`${field} w-32 text-right text-sm`} value={draft} onChange={setDraft} />
      {draft !== value && <button type="button" disabled={busy} className={btn.tonal} onClick={() => run(() => onSave(draft))}>Guardar</button>}
    </span>
  )
}

// The month at a glance. Everything comes from the backend Summary; onSavingsChange is only given while the month is open.
export default function SummaryBox({ s, onSavingsChange }: { s: Summary; onSavingsChange?: (amount: number) => Promise<void> }) {
  return (
    <section
      aria-label="Resumen del mes"
      className="mb-4 flex flex-col gap-4 rounded-3xl bg-gradient-to-br from-primary to-indigo-400 p-6 text-white lg:flex-row lg:items-center lg:justify-between"
    >
      <div>
        <div className="text-sm text-white/80">Saldo del mes</div>
        <div className={`text-4xl font-medium ${s.saldoMes < 0 ? 'text-red-200' : ''}`}>{formatCOP(s.saldoMes)}</div>
        <div className="mt-1 text-xs text-white/80">ingresos − gastos fijos − otros gastos − ahorro fijo</div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Pill flow="in" label="Ingresos esperados">{SIGN.in} {formatCOP(s.ingresosEsperados)}</Pill>
        <Pill flow="out" label="Gastos fijos">{SIGN.out} {formatCOP(s.gastosFijos)}</Pill>
        <Pill flow="out" label="Otros gastos">{SIGN.out} {formatCOP(s.gastadoFondo)}</Pill>
        {/* The key starts the draft over when the saved amount changes. */}
        <Pill flow="save" label="Ahorro fijo"><AhorroFijo key={s.ahorroFijo} value={s.ahorroFijo} onSave={onSavingsChange} /></Pill>
      </div>
    </section>
  )
}
