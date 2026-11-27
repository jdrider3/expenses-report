// PROTOTYPE: throwaway. Read-only renderings of the month page in three Material styles.
import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { MonthDetail } from '../api'
import { formatCOP } from '../util'

export const VARIANTS = [
  { key: 'A', name: 'Elevated cards' },
  { key: 'B', name: 'Outlined grid' },
  { key: 'C', name: 'Tonal rows' },
] as const
export type VariantKey = (typeof VARIANTS)[number]['key']

export function useVariant(): VariantKey {
  const [sp] = useSearchParams()
  const v = sp.get('variant')
  return VARIANTS.some((x) => x.key === v) ? (v as VariantKey) : 'A'
}

export function AppBar() {
  const v = useVariant()
  const link =
    v === 'A' ? 'text-white/80 hover:text-white' : v === 'B' ? 'text-zinc-600 hover:text-primary' : 'text-primary/80 hover:text-primary'
  const bar =
    v === 'A'
      ? 'bg-primary text-white shadow-md'
      : v === 'B'
        ? 'border-b border-zinc-300 bg-white text-primary'
        : 'bg-primary-container text-primary'
  return (
    <header className={`flex h-14 items-center gap-6 px-4 sm:px-6 ${bar}`}>
      <span className="text-lg font-medium">Finanzas</span>
      <nav className="flex gap-4 font-medium">
        <Link className={link} to="/">Meses</Link>
        <Link className={link} to="/plantillas">Gastos e ingresos recurrentes</Link>
      </nav>
    </header>
  )
}

export function PrototypeSwitcher() {
  const [, setSp] = useSearchParams()
  const cur = useVariant()
  const idx = VARIANTS.findIndex((v) => v.key === cur)
  const go = (delta: number) => {
    const next = VARIANTS[(idx + delta + VARIANTS.length) % VARIANTS.length].key
    setSp({ variant: next }, { replace: true })
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  if (import.meta.env.PROD) return null
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full bg-zinc-900 px-3 py-2 text-white shadow-xl">
      <button className="rounded-full px-3 py-1 hover:bg-white/20" onClick={() => go(-1)}>←</button>
      <span className="min-w-44 text-center font-medium">{cur} ({VARIANTS[idx].name})</span>
      <button className="rounded-full px-3 py-1 hover:bg-white/20" onClick={() => go(1)}>→</button>
    </div>
  )
}

const CHIP: Record<string, string> = {
  Pagado: 'bg-ok-container text-ok',
  Recibido: 'bg-ok-container text-ok',
  Pendiente: 'bg-warn-container text-warn',
  'N/A': 'bg-muted-container text-muted',
}
export const StatusChip = ({ status }: { status: string }) => (
  <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${CHIP[status]}`}>{status}</span>
)

export interface Theme {
  card: string
  head: string
  title: string
  chip: string
  table: string
  th: string
  tr: string
  td: string
  foot: string
}

const field =
  'w-full rounded bg-transparent px-2 py-1.5 hover:bg-black/5 focus:bg-white focus:outline-2 focus:outline-primary'

export function MonthTables({ d, t }: { d: MonthDetail; t: Theme }) {
  const s = d.summary
  const card = (title: string, total: string, body: React.ReactNode, className = '') => (
    <section className={`${t.card} ${className}`}>
      <div className={t.head}>
        <h2 className={t.title}>{title}</h2>
        <span className={t.chip}>{total}</span>
      </div>
      <div className="overflow-x-auto">{body}</div>
    </section>
  )
  const th = (label: string, right = false) => (
    <th className={`${t.th} ${right ? 'text-right' : 'text-left'}`}>{label}</th>
  )
  const right = `${t.td} text-right`

  const fixed = (
    <table className={t.table}>
      <thead><tr>{th('Categoría')}{th('Concepto')}{th('Fecha')}{th('Monto', true)}{th('Estado')}</tr></thead>
      <tbody>
        {d.fixed.map((r) => (
          <tr key={r.id} className={t.tr}>
            <td className={`${t.td} text-zinc-600`}>{r.category}</td>
            <td className={t.td}>{r.concept}</td>
            <td className={t.td}><input type="date" defaultValue={r.dueDate} className={field} /></td>
            <td className={t.td}><input type="number" defaultValue={r.amount} className={`${field} text-right`} /></td>
            <td className={t.td}><StatusChip status={r.status} /></td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className={t.foot}>
          <td className={t.td} colSpan={3}>Total gastos</td>
          <td className={right}>{formatCOP(s.gastosFijos)}</td>
          <td className={t.td}>{formatCOP(s.gastosPagados)} pagados</td>
        </tr>
      </tfoot>
    </table>
  )

  const incomes = (
    <table className={t.table}>
      <thead><tr>{th('Fuente')}{th('Monto', true)}{th('Estado')}</tr></thead>
      <tbody>
        {d.incomes.map((r) => (
          <tr key={r.id} className={t.tr}>
            <td className={t.td}>{r.source}</td>
            <td className={t.td}><input type="number" defaultValue={r.amount} className={`${field} text-right`} /></td>
            <td className={t.td}><StatusChip status={r.status} /></td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className={t.foot}>
          <td className={t.td}>Total ingresos</td>
          <td className={right}>{formatCOP(s.ingresosEsperados)}</td>
          <td className={t.td}>{formatCOP(s.ingresosRecibidos)} recibidos</td>
        </tr>
      </tfoot>
    </table>
  )

  const contributions = (
    <table className={t.table}>
      <thead><tr>{th('Concepto')}{th('Monto', true)}</tr></thead>
      <tbody>
        {d.contributions.map((c) => (
          <tr key={c.id} className={t.tr}>
            <td className={t.td}>Aporte Quincena {c.quincena}</td>
            <td className={t.td}><input type="number" defaultValue={c.amount} className={`${field} text-right`} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  const others = (
    <table className={t.table}>
      <thead><tr>{th('Fecha')}{th('Concepto')}{th('Categoría')}{th('Monto', true)}</tr></thead>
      <tbody>
        {d.variable.length === 0 && (
          <tr><td className={`${t.td} text-zinc-500`} colSpan={4}>Sin gastos registrados este mes.</td></tr>
        )}
        {d.variable.map((v) => (
          <tr key={v.id} className={t.tr}>
            <td className={t.td}>{v.date}</td>
            <td className={t.td}>{v.concept}</td>
            <td className={`${t.td} text-zinc-600`}>{v.category}</td>
            <td className={right}>{formatCOP(v.amount)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className={t.foot}>
          <td className={t.td} colSpan={3}>Gastado de {formatCOP(s.presupuestoFondo)}</td>
          <td className={right}>{formatCOP(s.gastadoFondo)}</td>
        </tr>
      </tfoot>
    </table>
  )

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {card('Gastos fijos y personales', formatCOP(s.gastosFijos), fixed, 'lg:col-span-7')}
      <div className="flex flex-col gap-4 lg:col-span-5">
        {card('Ingresos', formatCOP(s.ingresosEsperados), incomes)}
        {card('Aportes quincenales (Fondo común)', formatCOP(s.presupuestoFondo), contributions)}
      </div>
      {card('Otros gastos', `Disponible ${formatCOP(s.disponibleFondo)}`, others, 'lg:col-span-12')}
    </div>
  )
}

export function BackAndTitle({ title }: { title: string }) {
  return (
    <>
      <Link to="/" className="text-primary hover:underline">← Meses</Link>
      <h1 className="mt-1 mb-4 text-2xl font-medium">{title}</h1>
    </>
  )
}
