// PROTOTYPE: throwaway. Three Material styles for the month page (see ../pages/MonthPage.tsx ?variant=).
import type { MonthDetail } from '../api'
import { formatCOP, monthLabel } from '../util'
import { BackAndTitle, MonthTables, type Theme } from './shared'

const saldoColor = (n: number) => (n < 0 ? 'text-neg' : 'text-ok')

// A: elevated white cards, filled Saldo card, row dividers.
const themeA: Theme = {
  card: 'rounded-xl bg-white shadow-sm ring-1 ring-black/5',
  head: 'flex items-center justify-between px-4 pt-4 pb-2',
  title: 'text-base font-medium',
  chip: 'rounded-full bg-primary-container px-3 py-1 text-xs font-medium text-primary',
  table: 'w-full',
  th: 'px-4 h-10 text-xs font-medium tracking-wide text-zinc-500 uppercase',
  tr: 'border-t border-zinc-100 hover:bg-primary-container/40',
  td: 'px-4 h-10',
  foot: 'border-t-2 border-zinc-200 bg-zinc-50 font-medium',
}

export function VariantA({ d }: { d: MonthDetail }) {
  const s = d.summary
  const stats: [string, number, string][] = [
    ['Ingresos esperados', s.ingresosEsperados, `${formatCOP(s.ingresosRecibidos)} recibidos`],
    ['Gastos fijos', s.gastosFijos, `${formatCOP(s.gastosPendientes)} pendientes`],
    ['Aporte fondo común', s.presupuestoFondo, `${formatCOP(s.disponibleFondo)} disponible`],
  ]
  return (
    <main className="mx-auto max-w-[1400px] p-4 sm:p-6">
      <BackAndTitle title={monthLabel(d.month.year, d.month.month)} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(([l, v, sub]) => (
          <div key={l} className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-black/5">
            <div className="text-xs text-zinc-500">{l}</div>
            <div className="mt-1 text-2xl font-medium">{formatCOP(v)}</div>
            <div className="mt-1 text-xs text-zinc-500">{sub}</div>
          </div>
        ))}
        <div className="rounded-xl bg-primary p-4 text-white shadow-md">
          <div className="text-xs text-white/80">Saldo del mes</div>
          <div className="mt-1 text-2xl font-medium">{formatCOP(s.saldoMes)}</div>
          <div className="mt-1 text-xs text-white/80">ingresos − gastos fijos − aporte fondo</div>
        </div>
      </div>
      <MonthTables d={d} t={themeA} />
    </main>
  )
}

// B: flat outlined cards, single summary strip, gridlines + zebra rows, tonal header.
const themeB: Theme = {
  card: 'overflow-hidden rounded-lg border border-zinc-300 bg-white',
  head: 'flex items-center justify-between border-b border-zinc-300 px-4 py-2.5',
  title: 'text-sm font-medium text-primary',
  chip: 'text-xs font-medium text-zinc-600',
  table: 'w-full border-collapse',
  th: 'border-b border-r border-zinc-300 bg-primary-container px-3 h-9 text-xs font-medium text-primary last:border-r-0',
  tr: 'even:bg-zinc-50 hover:bg-primary-container/50 [&>td]:border-b [&>td]:border-r [&>td]:border-zinc-200 [&>td:last-child]:border-r-0',
  td: 'px-3 h-10',
  foot: 'bg-primary-container font-medium text-primary [&>td]:border-r [&>td]:border-primary/20 [&>td:last-child]:border-r-0',
}

export function VariantB({ d }: { d: MonthDetail }) {
  const s = d.summary
  const cells: [string, string, string][] = [
    ['Ingresos esperados', formatCOP(s.ingresosEsperados), ''],
    ['Gastos fijos', formatCOP(s.gastosFijos), ''],
    ['Aporte fondo común', formatCOP(s.presupuestoFondo), ''],
    ['Saldo del mes', formatCOP(s.saldoMes), saldoColor(s.saldoMes)],
  ]
  return (
    <main className="mx-auto max-w-[1400px] p-4 sm:p-6">
      <BackAndTitle title={monthLabel(d.month.year, d.month.month)} />
      <div className="mb-4 grid grid-cols-2 divide-x divide-zinc-300 rounded-lg border border-zinc-300 bg-white lg:grid-cols-4">
        {cells.map(([l, v, c]) => (
          <div key={l} className="px-4 py-3">
            <div className="text-xs text-zinc-500">{l}</div>
            <div className={`text-xl font-medium ${c}`}>{v}</div>
          </div>
        ))}
      </div>
      <MonthTables d={d} t={themeB} />
    </main>
  )
}

// C: tonal page, hero Saldo banner, borderless pill rows.
const themeC: Theme = {
  card: 'rounded-3xl bg-white/80 p-2',
  head: 'flex items-center justify-between px-4 pt-3 pb-2',
  title: 'text-base font-medium text-primary',
  chip: 'rounded-full bg-primary px-3 py-1 text-xs font-medium text-white',
  table: 'w-full border-separate border-spacing-y-1',
  th: 'px-4 h-8 text-xs font-medium text-zinc-500',
  tr: '[&>td]:bg-primary-container/40 hover:[&>td]:bg-primary-container [&>td:first-child]:rounded-l-full [&>td:last-child]:rounded-r-full',
  td: 'px-4 h-10',
  foot: 'font-medium [&>td]:border-t [&>td]:border-primary/30',
}

export function VariantC({ d }: { d: MonthDetail }) {
  const s = d.summary
  const pills: [string, number][] = [
    ['Ingresos esperados', s.ingresosEsperados],
    ['Gastos fijos', s.gastosFijos],
    ['Aporte fondo común', s.presupuestoFondo],
  ]
  return (
    <div className="min-h-screen bg-primary-container/60">
      <main className="mx-auto max-w-[1400px] p-4 sm:p-6">
        <BackAndTitle title={monthLabel(d.month.year, d.month.month)} />
        <div className="mb-4 flex flex-col gap-4 rounded-3xl bg-gradient-to-br from-primary to-indigo-400 p-6 text-white lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="text-sm text-white/80">Saldo del mes</div>
            <div className="text-4xl font-medium">{formatCOP(s.saldoMes)}</div>
            <div className="mt-1 text-xs text-white/80">ingresos − gastos fijos − aporte fondo</div>
          </div>
          <div className="flex flex-wrap gap-3">
            {pills.map(([l, v]) => (
              <div key={l} className="rounded-2xl bg-white/15 px-4 py-2">
                <div className="text-xs text-white/80">{l}</div>
                <div className="text-lg font-medium">{formatCOP(v)}</div>
              </div>
            ))}
          </div>
        </div>
        <MonthTables d={d} t={themeC} />
      </main>
    </div>
  )
}
