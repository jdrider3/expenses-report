import { type ReactNode, useState } from 'react'
import type { FixedTemplate, IncomeTemplate } from '../../api'
import { useReadOnly } from '../../ui/readOnly'
import { isPlantillasStep, useTour } from '../../ui/tour'
import { formatCOP } from '../../util'
import { AddButton } from './AddButton'
import { Tabs } from './Tabs'
import { type Template, TemplateSheet, templateName } from './TemplateSheet'

// In the order of the first-run guide's steps, which pick the tab by index.
const TABS = [
  { id: 'ingresos', label: 'Ingresos' },
  { id: 'fijos', label: 'Fijos' },
  { id: 'presupuesto', label: 'Presupuesto' },
  { id: 'ahorro', label: 'Ahorro' },
] as const

interface Props {
  loading: boolean
  loaded: boolean
  incomes: IncomeTemplate[]
  fixed: FixedTemplate[]
  fundForm: ReactNode
  savingsForm: ReactNode
  onAdd: (kind: 'income' | 'fixed') => void
  onReload: () => Promise<unknown>
  chosen: TemplatesTab
  onChoose: (tab: TemplatesTab) => void
}

export type TemplatesTab = (typeof TABS)[number]['id']

function Row({ template, sub, onOpen }: { template: Template; sub: string; onOpen: () => void }) {
  const { defaultAmount, active } = template.tpl
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-white px-4 py-2 text-left">
        <span className="min-w-0">
          <span className="block truncate font-medium">{templateName(template)}</span>
          <span className="block truncate text-xs text-zinc-500">{sub}</span>
        </span>
        <span className="text-right">
          <span className="block font-medium whitespace-nowrap">{formatCOP(defaultAmount)}</span>
          {!active && <span className="block text-xs text-muted">Inactivo</span>}
        </span>
      </button>
    </li>
  )
}

// No empty text while the lists are unknown: it would say there is nothing.
const list = (rows: ReactNode[], empty: string | false) =>
  rows.length > 0 ? <ul className="space-y-2">{rows}</ul> : empty && <p className="px-2 py-4 text-zinc-500">{empty}</p>

export function PhoneTemplates({ loading, loaded, incomes, fixed, fundForm, savingsForm, onAdd, onReload, chosen, onChoose }: Props) {
  const readOnly = useReadOnly()
  const tour = useTour()
  const [open, setOpen] = useState<Template | null>(null)
  const guided = isPlantillasStep(tour.step)
  const tab = isPlantillasStep(tour.step) ? TABS[tour.step].id : chosen

  return (
    <>
      <div data-tour={tab} className="space-y-2 overflow-clip rounded-3xl bg-page p-1">
        <Tabs label="Secciones del Plan Mensual" tabs={TABS} selected={tab} panelId="templates-panel" onSelect={onChoose} locked={guided} />
        <div role="tabpanel" id="templates-panel" aria-labelledby={`tab-${tab}`} className="space-y-2">
          {loading && (tab === 'ingresos' || tab === 'fijos') && <p className="px-2 py-4 text-zinc-500">Cargando…</p>}
          {tab === 'ingresos' && list(incomes.map((tpl) => (
            <Row key={tpl.id} template={{ kind: 'income', tpl }} sub="Ingreso de cada mes" onOpen={() => setOpen({ kind: 'income', tpl })} />
          )), loaded && 'Sin fuentes de ingreso.')}
          {tab === 'fijos' && list(fixed.map((tpl) => (
            <Row key={tpl.id} template={{ kind: 'fixed', tpl }} sub={`${tpl.category || 'Sin categoría'} · día ${tpl.dueDay}`}
              onOpen={() => setOpen({ kind: 'fixed', tpl })} />
          )), loaded && 'Sin gastos fijos en el plan.')}
          {tab === 'presupuesto' && <section aria-label="Presupuesto para Gastos del día a día" className="rounded-3xl bg-white py-3">{fundForm}</section>}
          {tab === 'ahorro' && <section aria-label="Ahorro" className="rounded-3xl bg-white py-3">{savingsForm}</section>}
        </div>
      </div>
      {!readOnly && tab === 'ingresos' && <AddButton label="Agregar ingreso" short="Ingreso" onClick={() => onAdd('income')} />}
      {!readOnly && tab === 'fijos' && <AddButton label="Agregar gasto fijo" short="Gasto fijo" onClick={() => onAdd('fixed')} />}
      {open && <TemplateSheet template={open} onClose={() => setOpen(null)} onSaved={onReload} />}
    </>
  )
}
