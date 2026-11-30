import { useEffect, useState } from 'react'
import { api, type FixedTemplate, type FundSettings, type IncomeTemplate, type SavingsSettings } from '../api'
import { toInt } from '../util'
import { FundFields } from '../components/FundFields'
import { PATHS, IconButton } from '../ui/icons'
import { MoneyInput } from '../ui/MoneyInput'
import { Section, TableWrap, Th } from '../ui/Section'
import { btn, cell, field, t } from '../ui/styles'
import { useBusy } from '../ui/useBusy'

const Active = ({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) => (
  <input aria-label="Activo" type="checkbox" className="size-4 accent-primary" checked={value} onChange={(e) => onChange(e.target.checked)} />
)

function FixedRow({ tpl, onChange }: { tpl: FixedTemplate; onChange: () => void }) {
  const [d, setD] = useState(tpl)
  const dirty = JSON.stringify(d) !== JSON.stringify(tpl)
  return (
    <tr className={t.tr}>
      <td className={t.td}><input aria-label="Categoría" className={cell} value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })} /></td>
      <td className={t.td}><input aria-label="Concepto" className={cell} value={d.concept} onChange={(e) => setD({ ...d, concept: e.target.value })} /></td>
      <td className={t.td}><input aria-label="Día" type="number" min={1} max={31} className={`${cell} w-16 text-right`} value={d.dueDay} onChange={(e) => setD({ ...d, dueDay: toInt(e.target.value) })} /></td>
      <td className={t.td}><MoneyInput aria-label="Monto" className={`${cell} w-32 text-right`} value={d.defaultAmount} onChange={(defaultAmount) => setD({ ...d, defaultAmount })} /></td>
      <td className={`${t.td} text-center`}><Active value={d.active} onChange={(active) => setD({ ...d, active })} /></td>
      <td className={`${t.td} whitespace-nowrap text-right`}>
        {dirty && <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={async () => { await api.saveFixedTemplate(d); onChange() }} />}
        <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteFixedTemplate(tpl.id); onChange() }} />
      </td>
    </tr>
  )
}

function IncomeRow({ tpl, onChange }: { tpl: IncomeTemplate; onChange: () => void }) {
  const [d, setD] = useState(tpl)
  const dirty = JSON.stringify(d) !== JSON.stringify(tpl)
  return (
    <tr className={t.tr}>
      <td className={t.td}><input aria-label="Fuente" className={cell} value={d.source} onChange={(e) => setD({ ...d, source: e.target.value })} /></td>
      <td className={t.td}><MoneyInput aria-label="Monto" className={`${cell} w-32 text-right`} value={d.defaultAmount} onChange={(defaultAmount) => setD({ ...d, defaultAmount })} /></td>
      <td className={`${t.td} text-center`}><Active value={d.active} onChange={(active) => setD({ ...d, active })} /></td>
      <td className={`${t.td} whitespace-nowrap text-right`}>
        {dirty && <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={async () => { await api.saveIncomeTemplate(d); onChange() }} />}
        <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteIncomeTemplate(tpl.id); onChange() }} />
      </td>
    </tr>
  )
}

export default function TemplatesPage() {
  const [fixed, setFixed] = useState<FixedTemplate[]>([])
  const [incomes, setIncomes] = useState<IncomeTemplate[]>([])
  const [nf, setNf] = useState({ category: '', concept: '', dueDay: 1, defaultAmount: 0, active: true })
  const [ni, setNi] = useState({ source: '', defaultAmount: 0, active: true })
  const [busyF, runF] = useBusy()
  const [busyI, runI] = useBusy()
  const [fund, setFund] = useState<FundSettings | null>(null)
  const [fundError, setFundError] = useState('')
  const [busyFund, runFund] = useBusy()
  const [savings, setSavings] = useState<SavingsSettings | null>(null)
  const [savingsError, setSavingsError] = useState('')
  const [busySavings, runSavings] = useBusy()

  const load = () => {
    api.listFixedTemplates().then(setFixed)
    api.listIncomeTemplates().then(setIncomes)
    api.getFundSettings().then(setFund)
    api.getSavingsSettings().then(setSavings)
  }
  useEffect(load, [])

  return (
    <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-medium">Gastos e ingresos recurrentes</h1>
        <p className="mt-1 text-zinc-600">Se copian a cada mes nuevo. Cambiarlos no modifica meses ya creados.</p>
      </div>

      <Section title="Presupuesto para Otros gastos">
        <p className="px-4 pb-1 text-xs text-zinc-500">
          Presupuesto disponible para Otros gastos. Se propone al crear cada mes y queda fijo en ese mes.
        </p>
        {fund && (
          <form
            className="flex flex-wrap items-end gap-3 px-4 py-3"
            onSubmit={(e) => {
              e.preventDefault()
              setFundError('')
              return runFund(async () => {
                try { await api.saveFundSettings(fund) } catch (err) { setFundError((err as Error).message) }
              })
            }}
          >
            <FundFields value={fund} onChange={setFund} />
            <button type="submit" disabled={busyFund} className={btn.filled}>Guardar presupuesto</button>
          </form>
        )}
        {fundError && <p role="alert" className="px-4 pb-3 text-sm text-neg">Error: {fundError}</p>}
      </Section>

      <Section title="Ahorro">
        <p className="px-4 pb-1 text-xs text-zinc-500">
          Ahorro inicial que se propone al crear cada mes (queda fijo en ese mes) y la meta de ahorro. El ahorro no forma parte del saldo.
        </p>
        {savings && (
          <form
            className="flex flex-wrap items-end gap-3 px-4 py-3"
            onSubmit={(e) => {
              e.preventDefault()
              setSavingsError('')
              return runSavings(async () => {
                try { await api.saveSavingsSettings(savings) } catch (err) { setSavingsError((err as Error).message) }
              })
            }}
          >
            <div className="flex flex-col gap-1 text-xs text-zinc-500">
              <label htmlFor="ahorro-defecto">Ahorro inicial por defecto</label>
              <MoneyInput id="ahorro-defecto" aria-label="Ahorro inicial por defecto" className={`${field} w-44 text-right text-sm text-zinc-900`} value={savings.defaultBase} onChange={(defaultBase) => setSavings({ ...savings, defaultBase })} />
            </div>
            <div className="flex flex-col gap-1 text-xs text-zinc-500">
              <label htmlFor="ahorro-meta">Meta de ahorro</label>
              <MoneyInput id="ahorro-meta" aria-label="Meta de ahorro" className={`${field} w-44 text-right text-sm text-zinc-900`} value={savings.goal} onChange={(goal) => setSavings({ ...savings, goal })} />
            </div>
            <button type="submit" disabled={busySavings} className={btn.filled}>Guardar ahorro</button>
          </form>
        )}
        {savingsError && <p role="alert" className="px-4 pb-3 text-sm text-neg">Error: {savingsError}</p>}
      </Section>

      <Section title="Gastos fijos">
        <TableWrap>
          <table className={t.table}>
            <thead><tr><Th>Categoría</Th><Th>Concepto</Th><Th right>Día</Th><Th right>Monto</Th><Th>Activo</Th><Th /></tr></thead>
            <tbody>{fixed.map((tpl) => <FixedRow key={`${tpl.id}-${JSON.stringify(tpl)}`} tpl={tpl} onChange={load} />)}</tbody>
          </table>
        </TableWrap>
        <form
          className="flex flex-wrap items-center gap-2 px-4 py-3"
          onSubmit={(e) => { e.preventDefault(); return runF(async () => { await api.saveFixedTemplate(nf); setNf({ ...nf, concept: '' }); load() }) }}
        >
          <input aria-label="Categoría" placeholder="Categoría" className={`${field} w-40`} value={nf.category} onChange={(e) => setNf({ ...nf, category: e.target.value })} />
          <input aria-label="Concepto" placeholder="Concepto" required className={`${field} w-48`} value={nf.concept} onChange={(e) => setNf({ ...nf, concept: e.target.value })} />
          <input aria-label="Día" type="number" min={1} max={31} className={`${field} w-20 text-right`} value={nf.dueDay} onChange={(e) => setNf({ ...nf, dueDay: toInt(e.target.value) })} />
          <MoneyInput aria-label="Monto" placeholder="Monto" className={`${field} w-40 text-right`} value={nf.defaultAmount} onChange={(defaultAmount) => setNf({ ...nf, defaultAmount })} />
          <button type="submit" disabled={busyF} className={btn.filled}>Agregar gasto fijo</button>
        </form>
      </Section>

      <Section title="Fuentes de ingreso">
        <TableWrap>
          <table className={t.table}>
            <thead><tr><Th>Fuente</Th><Th right>Monto</Th><Th>Activo</Th><Th /></tr></thead>
            <tbody>{incomes.map((tpl) => <IncomeRow key={`${tpl.id}-${JSON.stringify(tpl)}`} tpl={tpl} onChange={load} />)}</tbody>
          </table>
        </TableWrap>
        <form
          className="flex flex-wrap items-center gap-2 px-4 py-3"
          onSubmit={(e) => { e.preventDefault(); return runI(async () => { await api.saveIncomeTemplate(ni); setNi({ ...ni, source: '' }); load() }) }}
        >
          <input aria-label="Fuente" placeholder="Fuente" required className={`${field} w-48`} value={ni.source} onChange={(e) => setNi({ ...ni, source: e.target.value })} />
          <MoneyInput aria-label="Monto" placeholder="Monto" className={`${field} w-40 text-right`} value={ni.defaultAmount} onChange={(defaultAmount) => setNi({ ...ni, defaultAmount })} />
          <button type="submit" disabled={busyI} className={btn.filled}>Agregar ingreso</button>
        </form>
      </Section>
    </main>
  )
}
