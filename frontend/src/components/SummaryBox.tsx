import { useEffect, useState } from 'react'
import type { Summary } from '../api'
import { FLOW, type Flow } from '../ui/Section'
import { formatCOP } from '../util'

const SIGN = { in: '+', out: '−' } as const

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

const FORMULA = 'ingresos − gastos fijos − gastos del día a día − ahorro fijo'

// The saldo with its calculation one click away: hovering gives the formula, clicking shows it with the month's numbers.
export function SaldoValue({ s }: { s: Summary }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    const close = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [open])
  const rows: [string, string][] = [
    ['Ingresos esperados', formatCOP(s.ingresosEsperados)],
    ['− Gastos fijos', formatCOP(s.gastosFijos)],
    ['− Gastos del día a día', formatCOP(s.gastadoFondo)],
    ['− Ahorro fijo', formatCOP(s.ahorroFijo)],
  ]
  return (
    <div className="relative inline-block">
      <button
        type="button"
        title={FORMULA}
        aria-expanded={open}
        aria-label={`Saldo del mes ${formatCOP(s.saldoMes)}, ver cálculo`}
        onClick={() => setOpen((o) => !o)}
        className={`cursor-pointer rounded-lg text-4xl font-medium underline decoration-white/40 decoration-dotted underline-offset-4 ${s.saldoMes < 0 ? 'text-red-200' : ''}`}
      >
        {formatCOP(s.saldoMes)}
      </button>
      {open && (
        <section aria-label="Cálculo del saldo" className="absolute left-0 top-full z-10 mt-2 w-72 rounded-2xl bg-white p-4 text-sm text-zinc-900 shadow-lg">
          <dl>
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-0.5">
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-4 border-t border-zinc-200 pt-1 font-medium">
            <dt>Saldo del mes</dt>
            <dd>{formatCOP(s.saldoMes)}</dd>
          </div>
          </dl>
        </section>
      )}
    </div>
  )
}

// The month at a glance. Everything comes from the backend Summary. The fixed Ahorro is in the savings panel, next to the goal.
export default function SummaryBox({ s }: { s: Summary }) {
  return (
    <section
      aria-label="Resumen del mes"
      className="mb-4 flex flex-col gap-4 rounded-3xl bg-gradient-to-br from-primary to-indigo-400 p-6 text-white lg:flex-row lg:items-center lg:justify-between"
    >
      <div>
        <div className="text-sm text-white/80">Saldo del mes</div>
        <SaldoValue s={s} />
      </div>
      <div className="flex flex-wrap gap-3">
        <Pill flow="in" label="Ingresos esperados">{SIGN.in} {formatCOP(s.ingresosEsperados)}</Pill>
        <Pill flow="out" label="Gastos fijos">{SIGN.out} {formatCOP(s.gastosFijos)}</Pill>
        <Pill flow="out" label="Gastos del día a día">{SIGN.out} {formatCOP(s.gastadoFondo)}</Pill>
      </div>
    </section>
  )
}
