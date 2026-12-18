import { type KeyboardEvent, type ReactNode, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api, type MonthDetail } from '../../api'
import { EntryDialog, type EntryValues } from '../../ui/EntryDialog'
import { LEVEL_BAR, LEVEL_LABEL, LEVEL_TEXT } from '../../ui/fundLevel'
import { useReadOnly } from '../../ui/readOnly'
import { useBoardPath } from '../../ui/useBoardPath'
import {
  daysUntil, errorMessage, formatCOP, formatShortDate, formatSigned, fundLevel, localDate, monthElapsed, monthLabel, spendPace, today,
  withRunningBalance,
} from '../../util'
import { CloseReportView } from '../CloseReportView'
import { OverspendNotice } from '../OverspendNotice'
import { SaldoValue } from '../SummaryBox'
import { type Change, type Entry, EntrySheet, entryName } from './EntrySheet'
import { type SavingsChanges, SavingsTab } from './SavingsTab'
import { StatusChip } from './StatusChip'

export const TOAST_MS = 8000

const TABS = [
  { id: 'diarios', label: 'Diarios' },
  { id: 'fijos', label: 'Fijos' },
  { id: 'ingresos', label: 'Ingresos' },
  { id: 'ahorro', label: 'Ahorro' },
] as const
export type MonthTab = (typeof TABS)[number]['id']

const ADD = {
  diarios: { short: 'Gasto', button: 'Agregar gasto', title: 'Nuevo gasto', name: 'Concepto', category: true },
  fijos: { short: 'Gasto fijo', button: 'Agregar gasto fijo', title: 'Nuevo gasto fijo', name: 'Concepto', category: true },
  ingresos: { short: 'Ingreso', button: 'Agregar ingreso', title: 'Nuevo ingreso', name: 'Fuente', category: false },
  ahorro: null,
}

const secondary = 'min-h-12 w-full rounded-full border border-primary font-medium text-primary disabled:opacity-50'

const shortDay = (iso: string) => formatShortDate(iso).replace(/ \d{4}$/, '')

function dueText(iso: string): { text: string; tone: string } {
  const days = daysUntil(iso)
  if (days !== null && days < 0) return { text: `venció hace ${-days} ${days === -1 ? 'día' : 'días'}`, tone: 'text-neg' }
  if (days === 0) return { text: 'vence hoy', tone: 'text-neg' }
  if (days === 1) return { text: 'vence mañana', tone: 'text-amber-800' }
  if (days !== null && days <= 3) return { text: `vence en ${days} días`, tone: 'text-amber-800' }
  return { text: shortDay(iso), tone: 'text-zinc-500' }
}

function Card({ label, value, tone = '', note, share, bar }:
  { label: string; value: string; tone?: string; note: string; share: number; bar: string }) {
  return (
    <div className="rounded-3xl bg-white px-4 py-3">
      <p className="flex justify-between gap-3"><span className="text-zinc-600">{label}</span><strong className={tone}>{value}</strong></p>
      <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-primary-container">
        <div className={`h-full ${bar}`} style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }} />
      </div>
      <p className="mt-1 text-xs text-zinc-500">{note}</p>
    </div>
  )
}

function Row({ entry, sub, subTone = 'text-zinc-500', onOpen }: { entry: Entry; sub: string; subTone?: string; onOpen: () => void }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-white px-4 py-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{entryName(entry)}</span>
          <span className={`block truncate text-xs ${subTone}`}>{sub}</span>
        </span>
        <span className="flex flex-col items-end gap-1">
          <span className="font-medium whitespace-nowrap">{formatCOP(entry.e.amount)}</span>
          {entry.kind !== 'variable' && <StatusChip status={entry.e.status} />}
        </span>
      </button>
    </li>
  )
}

const list = (rows: ReactNode[], empty: string) =>
  rows.length > 0 ? <ul className="space-y-2">{rows}</ul> : <p className="px-2 py-4 text-zinc-500">{empty}</p>

interface Props {
  month: MonthDetail
  busy: boolean
  error: string
  onReload: () => Promise<unknown>
  onSavings: (changes: SavingsChanges) => Promise<void>
  onCloseMonth: () => void
  onReopen: () => void
}

// The month on a phone: the saldo, one list at a time behind tabs, and a sheet for whatever is tapped.
export function PhoneMonth({ month: d, busy, error, onReload, onSavings, onCloseMonth, onReopen }: Props) {
  const { month, summary: s } = d
  const readOnly = useReadOnly()
  const boardPath = useBoardPath()
  const closed = Boolean(month.closedAt)
  const locked = closed || readOnly
  const now = new Date()
  const current = month.year === now.getFullYear() && month.month === now.getMonth() + 1
  const location = useLocation()
  const asked = (location.state as { tab?: MonthTab } | null)?.tab
  const [tab, setTab] = useState<MonthTab>(asked ?? (current ? 'diarios' : 'fijos'))
  const [seen, setSeen] = useState(location.key)
  if (location.key !== seen) {
    setSeen(location.key)
    if (asked) setTab(asked)
  }
  const [open, setOpen] = useState<Entry | null>(null)
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState<Change | null>(null)
  const [undoError, setUndoError] = useState('')
  // Set once a daily expense is added or changed: from then on the notice shows while the budget is overspent.
  const [spent, setSpent] = useState(false)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast])

  const show = (entry: Entry) => { setToast(null); setUndoError(''); setOpen(entry) }

  const undo = async (change: Change) => {
    setToast(null)
    try {
      await change.undo()
      await onReload()
    } catch (err) {
      setUndoError(errorMessage(err))
    }
  }

  const add = async (v: EntryValues) => {
    if (tab === 'diarios') {
      await api.saveVariable({ monthId: month.id, date: v.date, concept: v.name, category: v.category, amount: v.amount })
      setSpent(true)
    } else if (tab === 'fijos') {
      await api.saveFixed({ monthId: month.id, category: v.category, concept: v.name, dueDate: v.date, amount: v.amount, status: 'Pendiente' })
    } else {
      await api.saveIncome({ monthId: month.id, source: v.name, amount: v.amount, status: 'Pendiente' })
    }
    await onReload()
  }

  const arrows = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    const next = TABS[(TABS.findIndex((x) => x.id === tab) + step + TABS.length) % TABS.length].id
    setTab(next)
    e.currentTarget.querySelector<HTMLElement>(`#tab-${next}`)?.focus()
  }

  const level = fundLevel(s.disponibleFondo, s.presupuestoFondo)
  const pace = spendPace(s.gastadoFondo, s.presupuestoFondo, monthElapsed(month.year, month.month))
  const adds = ADD[tab]
  const spending = withRunningBalance(d.variable, s.presupuestoFondo)
  const entries: Entry[] = [
    ...d.fixed.map((e) => ({ kind: 'fixed' as const, e })),
    ...d.incomes.map((e) => ({ kind: 'income' as const, e })),
    ...spending.map(({ row, available }) => ({ kind: 'variable' as const, e: row, available })),
  ]
  const shown = open && (entries.find((x) => x.kind === open.kind && x.e.id === open.e.id) ?? open)
  const flows = [
    ['▲ Ingresos', s.ingresosEsperados],
    ['▼ Gastos fijos', s.gastosFijos],
    ['▼ Otros gastos', s.gastadoFondo],
    ['→ Ahorro fijo', s.ahorroFijo],
  ] as const

  return (
    <main className="space-y-3 p-3 pb-24">
      <h1 className="text-xl font-medium">
        <Link to={boardPath('/meses')} aria-label={`${monthLabel(month.year, month.month)}, ver todos los meses`}
          className="inline-flex min-h-11 items-center gap-1">
          {monthLabel(month.year, month.month)}
          <span aria-hidden="true" className="text-primary">▾</span>
        </Link>
      </h1>
      {closed && <p role="status" className="rounded-2xl bg-muted-container px-4 py-3">Mes cerrado el {localDate(month.closedAt ?? '')}. Está en modo lectura.</p>}
      {(error || undoError) && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error || undoError}</p>}

      <section aria-label="Resumen del mes" data-tour="mes" className="rounded-3xl bg-gradient-to-br from-primary to-indigo-400 px-4 py-3 text-white">
        <p className="text-xs">Saldo del mes</p>
        <SaldoValue s={s} />
        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
          {flows.map(([label, value]) => (
            <div key={label} className="flex flex-wrap justify-between gap-x-2">
              <dt>{label}</dt>
              <dd className="font-medium">{formatCOP(value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div role="tablist" aria-label="Secciones del mes" onKeyDown={arrows} className="sticky top-14 z-[5] grid grid-cols-4 gap-1 bg-page py-1">
        {TABS.map((x) => (
          <button key={x.id} id={`tab-${x.id}`} type="button" role="tab" aria-selected={tab === x.id} aria-controls="month-panel"
            tabIndex={tab === x.id ? 0 : -1} onClick={() => setTab(x.id)}
            className={`min-h-11 rounded-full text-sm font-medium ${tab === x.id ? 'bg-primary text-white' : 'bg-white text-primary'}`}>
            {x.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="month-panel" aria-labelledby={`tab-${tab}`} className="space-y-2">
        {tab === 'diarios' && (
          <>
            {spent && s.disponibleFondo < 0 && <OverspendNotice s={s} onDismiss={() => setSpent(false)} />}
            <Card label="Disponible" value={formatSigned(s.disponibleFondo)} tone={LEVEL_TEXT[level]}
              share={s.presupuestoFondo > 0 ? s.disponibleFondo / s.presupuestoFondo : 0} bar={LEVEL_BAR[level]}
              note={`Gastado ${formatCOP(s.gastadoFondo)} de ${formatCOP(s.presupuestoFondo)}`} />
            {d.contributions.length > 1 && (
              <p className="px-2 text-xs text-zinc-500">
                {d.contributions.map((c) => `Quincena ${c.quincena}: ${formatCOP(c.amount)}`).join(' · ')}
              </p>
            )}
            {LEVEL_LABEL[level] && <p className={`px-2 text-xs font-medium ${LEVEL_TEXT[level]}`}>{LEVEL_LABEL[level]}</p>}
            {pace?.ahead && (
              <p className="px-2 text-xs text-warn">
                Ritmo de gasto alto: {Math.round(pace.spentShare * 100)}% del presupuesto gastado, {Math.round(pace.elapsed * 100)}% del mes transcurrido.
              </p>
            )}
            {list([...spending].reverse().map(({ row, available }) => (
              <Row key={row.id} entry={{ kind: 'variable', e: row, available }} sub={`${row.category || 'Sin categoría'} · ${shortDay(row.date)}`}
                onOpen={() => show({ kind: 'variable', e: row, available })} />
            )), 'Sin gastos registrados este mes.')}
          </>
        )}
        {tab === 'fijos' && (
          <>
            <Card label="Por pagar" value={formatCOP(s.gastosPendientes)} share={s.gastosFijos > 0 ? s.gastosPagados / s.gastosFijos : 0}
              bar="bg-ok" note={`${formatCOP(s.gastosPagados)} de ${formatCOP(s.gastosFijos)} pagados`} />
            {list(d.fixed.map((e) => {
              const due = e.status === 'Pendiente' && !closed ? dueText(e.dueDate) : { text: shortDay(e.dueDate), tone: 'text-zinc-500' }
              return <Row key={e.id} entry={{ kind: 'fixed', e }} sub={`${e.category || 'Sin categoría'} · ${due.text}`} subTone={due.tone}
                onOpen={() => show({ kind: 'fixed', e })} />
            }), 'Sin gastos fijos este mes.')}
          </>
        )}
        {tab === 'ingresos' && (
          <>
            <Card label="Recibido" value={formatCOP(s.ingresosRecibidos)} share={s.ingresosEsperados > 0 ? s.ingresosRecibidos / s.ingresosEsperados : 0}
              bar="bg-ok" note={`de ${formatCOP(s.ingresosEsperados)} esperados`} />
            {list(d.incomes.map((e) => (
              <Row key={e.id} entry={{ kind: 'income', e }} sub="Ingreso del mes" onOpen={() => show({ kind: 'income', e })} />
            )), 'Sin ingresos este mes.')}
          </>
        )}
        {tab === 'ahorro' && <SavingsTab s={s} onChange={locked ? undefined : onSavings} />}
      </div>

      {d.report && (
        <section aria-label="Reporte de cierre" className="rounded-3xl bg-white pt-3">
          <h2 className="px-4 pb-2 font-medium text-primary">Reporte de cierre</h2>
          <CloseReportView report={d.report} />
        </section>
      )}
      {!readOnly && (closed
        ? <button type="button" disabled={busy} className={secondary} onClick={onReopen}>Reabrir mes</button>
        : <button type="button" className={secondary} onClick={onCloseMonth}>Cerrar mes</button>)}

      {!locked && adds && (
        <button type="button" aria-label={adds.button} onClick={() => setAdding(true)}
          className="fixed right-4 bottom-[5.5rem] z-10 min-h-14 rounded-2xl bg-primary-dark px-5 font-medium text-white shadow-lg">
          + {adds.short}
        </button>
      )}
      {toast && (
        <div role="status" className="fixed inset-x-3 bottom-[9.5rem] z-10 flex min-h-12 items-center gap-2 rounded-2xl bg-zinc-800 py-1 pr-2 pl-4 text-white">
          <span className="min-w-0 flex-1">{toast.message}</span>
          <button type="button" className="min-h-11 rounded-full px-3 font-bold text-indigo-200" onClick={() => undo(toast)}>Deshacer</button>
        </div>
      )}

      {shown && (
        <EntrySheet entry={shown} locked={locked} onClose={() => setOpen(null)}
          onSaved={(change) => {
            if (shown.kind === 'variable') setSpent(true)
            setToast(change ?? null)
            return onReload()
          }} />
      )}
      {adding && adds && (
        <EntryDialog title={adds.title} nameLabel={adds.name} withCategory={adds.category}
          date={tab === 'diarios' ? today() : tab === 'fijos' ? `${month.year}-${String(month.month).padStart(2, '0')}-01` : undefined}
          onSubmit={add} onClose={() => setAdding(false)} />
      )}
    </main>
  )
}
