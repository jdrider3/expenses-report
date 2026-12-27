import { useCallback, useEffect, useState } from 'react'
import { api, type FixedTemplate, type FundSettings, type IncomeTemplate, type SavingsSettings } from '../api'
import { errorMessage, formatCOP } from '../util'
import { FundFields } from '../components/FundFields'
import { PhoneTemplates, type TemplatesTab } from '../components/phone/PhoneTemplates'
import { PlantillasTour } from '../components/PlantillasTour'
import { CategorySelect } from '../ui/CategorySelect'
import { DaySlider } from '../ui/DaySlider'
import { DebtLinkButton } from '../ui/DebtLink'
import { EntryDialog } from '../ui/EntryDialog'
import type { EntryValues } from '../ui/EntryForm'
import { PATHS, IconButton } from '../ui/icons'
import { MoneyInput } from '../ui/MoneyInput'
import { useReadOnly } from '../ui/readOnly'
import { Section, TableWrap, Th } from '../ui/Section'
import { btn, cell, field, t } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { useLayoutIsPhone } from '../ui/useIsPhone'
import { isPlantillasStep, useTour } from '../ui/tour'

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
      <td className={t.td}>{readOnly ? d.category : <CategorySelect value={d.category} onChange={(category) => setD({ ...d, category })} selectClass={cell} inputClass={cell} />}</td>
      <td className={t.td}>{readOnly ? d.concept : <input aria-label="Concepto" className={cell} value={d.concept} onChange={(e) => setD({ ...d, concept: e.target.value })} />}</td>
      <td className={t.td}>{readOnly ? d.dueDay : <DaySlider aria-label="Día" compact value={d.dueDay} onChange={(dueDay) => setD({ ...d, dueDay })} />}</td>
      <td className={t.td}><MoneyInput aria-label="Monto" className={`${cell} w-32 text-right`} value={d.defaultAmount} onChange={(defaultAmount) => setD({ ...d, defaultAmount })} /></td>
      <td className={`${t.td} text-center`}><Active value={d.active} onChange={(active) => setD({ ...d, active })} /></td>
      <td className={`${t.td} whitespace-nowrap text-right`}>
        {dirty && <IconButton label="Guardar" d={PATHS.check} tone="primary" onClick={async () => { await api.saveFixedTemplate(d); onChange() }} />}
        {!readOnly && <IconButton label="Eliminar" d={PATHS.trash} tone="danger" onClick={async () => { await api.deleteFixedTemplate(tpl.id); onChange() }} />}
      </td>
    </tr>
  )
}

function DebtRow({ tpl, debtId }: { tpl: FixedTemplate; debtId: number }) {
  return (
    <tr className={t.tr}>
      <td className={t.td}><span className="block px-2 py-1.5">{tpl.category}</span></td>
      <td className={t.td}><span className="block px-2 py-1.5">{tpl.concept}</span></td>
      <td className={t.td}><DaySlider aria-label="Día" compact locked value={tpl.dueDay} onChange={() => {}} /></td>
      <td className={t.td}><span className="block px-2 py-1.5 text-right">{formatCOP(tpl.defaultAmount)}</span></td>
      <td className={`${t.td} text-center`}><input aria-label="Activo" type="checkbox" className="size-4 accent-primary" checked disabled /></td>
      <td className={`${t.td} whitespace-nowrap text-right`}><DebtLinkButton id={debtId} /></td>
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
  const tour = useTour()
  // Saved from the first-run guide, which asks for the budget and the ahorro even when they stay at 0.
  const [fundSaved, setFundSaved] = useState(false)
  const [savingsSaved, setSavingsSaved] = useState(false)

  const phone = useLayoutIsPhone()
  const [tab, setTab] = useState<TemplatesTab>('ingresos')

  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')

  const load = useCallback(() => Promise.all([
    api.listFixedTemplates().then(setFixed),
    api.listIncomeTemplates().then(setIncomes),
  ]).then(() => { setLoaded(true); setLoadError('') }).catch((e) => setLoadError(errorMessage(e))), [])
  useEffect(() => {
    load()
    const failed = (e: unknown) => setLoadError(errorMessage(e))
    api.getFundSettings().then(setFund).catch(failed)
    api.getSavingsSettings().then(setSavings).catch(failed)
  }, [load])

  const saveFund = () => {
    if (!fund) return
    setFundError('')
    return runFund(async () => {
      try { await api.saveFundSettings(fund); setFundSaved(true) } catch (err) { setFundError((err as Error).message) }
    })
  }
  const saveSavings = () => {
    if (!savings) return
    setSavingsError('')
    return runSavings(async () => {
      try { await api.saveSavingsSettings(savings); setSavingsSaved(true) } catch (err) { setSavingsError((err as Error).message) }
    })
  }
  const addIncome = async (v: EntryValues) => {
    await api.saveIncomeTemplate({ source: v.name, defaultAmount: v.amount, active: true })
    load()
  }
  const addFixed = async (v: EntryValues) => {
    await api.saveFixedTemplate({ category: v.category, concept: v.name, dueDay: v.dueDay ?? 1, defaultAmount: v.amount, active: true })
    load()
  }

  const heading = (
    <div>
      <h1 className="text-2xl font-medium">Plan Mensual</h1>
      <p className="mt-1 text-zinc-600">Tus ingresos y gastos de cada mes se copian a cada mes nuevo. Cambiarlos no modifica meses ya creados.</p>
      {tour.eligible && tour.step === null && !readOnly && (
        <button type="button" className="mt-2 text-sm text-primary underline" onClick={tour.start}>Ver guía de nuevo</button>
      )}
      {loadError && <p role="alert" className="mt-2 text-sm text-neg">Error: {loadError}</p>}
    </div>
  )
  const fundForm = (
    <>
      <p className="px-4 pb-1 text-xs text-zinc-500">
        Presupuesto disponible para Gastos del día a día. Se propone al crear cada mes y queda fijo en ese mes.
      </p>
      {fund && (
        <form
          className="flex flex-wrap items-end gap-3 px-4 py-3"
          onSubmit={(e) => { e.preventDefault(); return saveFund() }}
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
    </>
  )
  const savingsForm = (
    <>
      <p className="px-4 pb-1 text-xs text-zinc-500">
        Ahorro fijo que se propone al crear cada mes (se puede cambiar mientras el mes esté abierto) y la meta de ahorro con la que arranca cada mes (también se puede cambiar mes a mes). El ahorro fijo se descuenta del saldo del mes; la meta se alcanza con ese ahorro y lo que quede del saldo.
      </p>
      {savings && (
        <form
          className="flex flex-wrap items-end gap-3 px-4 py-3"
          onSubmit={(e) => { e.preventDefault(); return saveSavings() }}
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
    </>
  )
  const overlays = (
    <>
      {isPlantillasStep(tour.step) && (
        <PlantillasTour
          step={tour.step} incomes={incomes.length} fixed={fixed.length}
          fund={{ value: fund, onChange: setFund, saved: fundSaved, busy: busyFund, onSave: () => { void saveFund() } }}
          savings={{ value: savings, onChange: setSavings, saved: savingsSaved, busy: busySavings, onSave: () => { void saveSavings() } }}
          onAddIncome={addIncome} onAddFixed={addFixed}
        />
      )}
      {adding === 'fixed' && (
        <EntryDialog
          title="Nuevo gasto fijo" nameLabel="Concepto" withCategory withDueDay
          onSubmit={addFixed}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'income' && (
        <EntryDialog
          title="Nueva fuente de ingreso" nameLabel="Fuente"
          onSubmit={addIncome}
          onClose={() => setAdding(null)}
        />
      )}
    </>
  )

  if (phone) {
    return (
      <main className="space-y-3 p-3 pb-24">
        {heading}
        <PhoneTemplates loading={!loaded && !loadError} loaded={loaded} incomes={incomes} fixed={fixed} fundForm={fundForm} savingsForm={savingsForm} onAdd={setAdding} onReload={load} chosen={tab} onChoose={setTab} />
        {overlays}
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      {heading}
      <Section title="Fuentes de ingreso" tour="ingresos">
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
      <Section title="Gastos fijos" tour="fijos">
        <TableWrap>
          <table className={t.table}>
            <thead><tr><Th>Categoría</Th><Th>Concepto</Th><Th right>Día</Th><Th right>Monto</Th><Th>Activo</Th><Th /></tr></thead>
            <tbody>{fixed.map((tpl) => (tpl.debtId
              ? <DebtRow key={`debt-${tpl.debtId}`} tpl={tpl} debtId={tpl.debtId} />
              : <FixedRow key={`${tpl.id}-${JSON.stringify(tpl)}`} tpl={tpl} onChange={load} />))}</tbody>
          </table>
        </TableWrap>
        {!readOnly && (
          <div className="px-4 py-3">
            <button type="button" className={btn.filled} onClick={() => setAdding('fixed')}>Agregar gasto fijo</button>
          </div>
        )}
      </Section>

      <Section title="Presupuesto para Gastos del día a día" tour="presupuesto">
        {fundForm}
      </Section>

      <Section title="Ahorro" tour="ahorro">
        {savingsForm}
      </Section>

      {overlays}
    </main>
  )
}
