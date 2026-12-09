import { useEffect, useState } from 'react'
import { api, type FixedTemplate, type FundSettings, type IncomeTemplate, type SavingsSettings } from '../api'
import { formatCOP, toInt } from '../util'
import { FundFields } from '../components/FundFields'
import { EntryDialog } from '../ui/EntryDialog'
import { PATHS, IconButton } from '../ui/icons'
import { MoneyInput } from '../ui/MoneyInput'
import { useReadOnly } from '../ui/readOnly'
import { Section, TableWrap, Th } from '../ui/Section'
import { btn, cell, field, t } from '../ui/styles'
import { useBusy } from '../ui/useBusy'

function Active({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  if (useReadOnly()) return <span>{value ? 'Sí' : 'No'}</span>
  return <input aria-label="Activo" type="checkbox" className="size-4 accent-primary" checked={value} onChange={(e) => onChange(e.target.checked)} />
}

function FixedRow({ tpl, onChange }: { tpl: FixedTemplate; onChange: () => void }) {
  const [d, setD] = useState(tpl)
  const dirty = JSON.stringify(d) !== JSON.stringify(tpl)
  const readOnly = useReadOnly()
  return (
    <tr className={t.tr}>
      <td className={t.td}>{readOnly ? d.category : <input aria-label="Categoría" className={cell} value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })} />}</td>
      <td className={t.td}>{readOnly ? d.concept : <input aria-label="Concepto" className={cell} value={d.concept} onChange={(e) => setD({ ...d, concept: e.target.value })} />}</td>
      <td className={t.td}>{readOnly ? d.dueDay : <input aria-label="Día" type="number" min={1} max={31} className={`${cell} w-16 text-right`} value={d.dueDay} onChange={(e) => setD({ ...d, dueDay: toInt(e.target.value) })} />}</td>
      <td className={t.td}><MoneyInput aria-label="Monto" className={`${cell} w-32 text-right`} value={d.defaultAmount} onChange={(defaultAmount) => setD({ ...d, defaultAmount })} /></td>
      <td className={`${t.td} text-center`}><Active value={d.active} onChange={(active) => setD({ ...d, active })} /></td>
      <td className={`${t.td} whitespace-nowrap text-right`}>
        {dirty && <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={async () => { await api.saveFixedTemplate(d); onChange() }} />}
        {!readOnly && <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteFixedTemplate(tpl.id); onChange() }} />}
      </td>
    </tr>
  )
}

function IncomeRow({ tpl, onChange }: { tpl: IncomeTemplate; onChange: () => void }) {
  const [d, setD] = useState(tpl)
  const dirty = JSON.stringify(d) !== JSON.stringify(tpl)
  const readOnly = useReadOnly()
  return (
    <tr className={t.tr}>
      <td className={t.td}>{readOnly ? d.source : <input aria-label="Fuente" className={cell} value={d.source} onChange={(e) => setD({ ...d, source: e.target.value })} />}</td>
      <td className={t.td}><MoneyInput aria-label="Monto" className={`${cell} w-32 text-right`} value={d.defaultAmount} onChange={(defaultAmount) => setD({ ...d, defaultAmount })} /></td>
      <td className={`${t.td} text-center`}><Active value={d.active} onChange={(active) => setD({ ...d, active })} /></td>
      <td className={`${t.td} whitespace-nowrap text-right`}>
        {dirty && <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={async () => { await api.saveIncomeTemplate(d); onChange() }} />}
        {!readOnly && <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteIncomeTemplate(tpl.id); onChange() }} />}
      </td>
    </tr>
  )
}

export default function TemplatesPage() {
  const [fixed, setFixed] = useState<FixedTemplate[]>([])
  const [incomes, setIncomes] = useState<IncomeTemplate[]>([])
  const [adding, setAdding] = useState<'fixed' | 'income' | null>(null)
  const [fund, setFund] = useState<FundSettings | null>(null)
  const [fundError, setFundError] = useState('')
  const [busyFund, runFund] = useBusy()
  const [savings, setSavings] = useState<SavingsSettings | null>(null)
  const [savingsError, setSavingsError] = useState('')
  const [busySavings, runSavings] = useBusy()
  const readOnly = useReadOnly()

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
            {readOnly
              ? <p className="text-sm">{fund.frequency}: {formatCOP(fund.aporte1)}{fund.frequency === 'Quincenal' && ` y ${formatCOP(fund.aporte2)}`}</p>
              : (
                <>
                  <FundFields value={fund} onChange={setFund} />
                  <button type="submit" disabled={busyFund} className={btn.filled}>Guardar presupuesto</button>
                </>
              )}
          </form>
        )}
        {fundError && <p role="alert" className="px-4 pb-3 text-sm text-neg">Error: {fundError}</p>}
      </Section>

      <Section title="Ahorro">
        <p className="px-4 pb-1 text-xs text-zinc-500">
          Ahorro fijo que se propone al crear cada mes (se puede cambiar mientras el mes esté abierto) y la meta de ahorro con la que arranca cada mes (también se puede cambiar mes a mes). El ahorro fijo se descuenta del saldo del mes; la meta se alcanza con ese ahorro y lo que quede del saldo.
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
              {readOnly ? <span>Ahorro fijo por defecto</span> : <label htmlFor="ahorro-defecto">Ahorro fijo por defecto</label>}
              <MoneyInput id="ahorro-defecto" aria-label="Ahorro fijo por defecto" className={`${field} w-44 text-right text-sm text-zinc-900`} value={savings.defaultBase} onChange={(defaultBase) => setSavings({ ...savings, defaultBase })} />
            </div>
            <div className="flex flex-col gap-1 text-xs text-zinc-500">
              {readOnly ? <span>Meta de ahorro</span> : <label htmlFor="ahorro-meta">Meta de ahorro</label>}
              <MoneyInput id="ahorro-meta" aria-label="Meta de ahorro" className={`${field} w-44 text-right text-sm text-zinc-900`} value={savings.goal} onChange={(goal) => setSavings({ ...savings, goal })} />
            </div>
            {!readOnly && <button type="submit" disabled={busySavings} className={btn.filled}>Guardar ahorro</button>}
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
        {!readOnly && (
          <div className="px-4 py-3">
            <button type="button" className={btn.filled} onClick={() => setAdding('fixed')}>Agregar gasto fijo</button>
          </div>
        )}
      </Section>

      <Section title="Fuentes de ingreso">
        <TableWrap>
          <table className={t.table}>
            <thead><tr><Th>Fuente</Th><Th right>Monto</Th><Th>Activo</Th><Th /></tr></thead>
            <tbody>{incomes.map((tpl) => <IncomeRow key={`${tpl.id}-${JSON.stringify(tpl)}`} tpl={tpl} onChange={load} />)}</tbody>
          </table>
        </TableWrap>
        {!readOnly && (
          <div className="px-4 py-3">
            <button type="button" className={btn.filled} onClick={() => setAdding('income')}>Agregar ingreso</button>
          </div>
        )}
      </Section>
      {adding === 'fixed' && (
        <EntryDialog
          title="Nuevo gasto fijo" nameLabel="Concepto" withCategory withDueDay
          onSubmit={async (v) => {
            await api.saveFixedTemplate({ category: v.category, concept: v.name, dueDay: v.dueDay ?? 1, defaultAmount: v.amount, active: true })
            load()
          }}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'income' && (
        <EntryDialog
          title="Nueva fuente de ingreso" nameLabel="Fuente"
          onSubmit={async (v) => {
            await api.saveIncomeTemplate({ source: v.name, defaultAmount: v.amount, active: true })
            load()
          }}
          onClose={() => setAdding(null)}
        />
      )}
    </main>
  )
}
