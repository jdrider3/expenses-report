import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type MonthDetail } from '../../api'
import MonthPage from '../../pages/MonthPage'
import { fixed, income, monthDetail, summary, variable } from '../../test/fixtures'
import { money } from '../../test/format'
import { stubScreen } from '../../test/screen'
import { ReadOnlyContext } from '../../ui/readOnly'
import { TOAST_MS } from './UndoBar'

vi.mock('../../api', () => ({
  api: {
    getMonth: vi.fn(), closeMonth: vi.fn(), reopenMonth: vi.fn(), setSavings: vi.fn(),
    saveFixed: vi.fn(), saveIncome: vi.fn(), saveVariable: vi.fn(), deleteFixed: vi.fn(), deleteIncome: vi.fn(), deleteVariable: vi.fn(),
  },
}))

const CLOSED = { id: 1, year: 2026, month: 12, savingsBase: 500_000, closedAt: '2026-12-31 10:00:00' }

async function setup(detail: MonthDetail = monthDetail(), { readOnly = false, state }: { readOnly?: boolean; state?: unknown } = {}) {
  vi.mocked(api.getMonth).mockResolvedValue(detail)
  render(
    <MemoryRouter initialEntries={[{ pathname: '/tableros/1/meses/1', state }]}>
      <ReadOnlyContext.Provider value={readOnly}>
        <Link to="/tableros/1/meses/2">otro mes</Link>
        <Link to="/tableros/1/meses/1" state={{ tab: 'fijos' }}>un aviso</Link>
        <Routes><Route path="/tableros/:boardId/meses/:id" element={<MonthPage />} /></Routes>
      </ReadOnlyContext.Provider>
    </MemoryRouter>,
  )
  await screen.findByRole('tablist')
}

const tab = (name: string) => screen.getByRole('tab', { name })
const selected = () => screen.getByRole('tab', { selected: true })
const openRow = (name: RegExp) => userEvent.click(within(screen.getByRole('tabpanel')).getByRole('button', { name }))
const sheet = (name: string) => within(screen.getByRole('dialog', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 12))
  stubScreen(true)
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('the month on a phone', () => {
  it('opens the current month on the daily expenses, with the saldo and no tables', async () => {
    await setup()
    expect(selected()).toHaveTextContent('Día a día')
    expect(screen.getByRole('region', { name: 'Resumen del mes' })).toHaveTextContent(money(3_900_000))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('tabpanel')).toHaveTextContent(/Quincena 1: .*Quincena 2: /)
    expect(screen.getByRole('link', { name: 'Diciembre 2026, ver todos los meses' })).toHaveAttribute('href', '/tableros/1/meses')
  })

  it('opens another month on the fixed expenses', async () => {
    await setup(monthDetail({ month: { id: 1, year: 2026, month: 11, savingsBase: 0 } }))
    expect(selected()).toHaveTextContent('Fijos')
  })

  it('opens the tab a notice asks for', async () => {
    await setup(monthDetail(), { state: { tab: 'fijos' } })
    expect(selected()).toHaveTextContent('Fijos')
  })

  it('moves to the tab a notice asks for when its month is already on screen', async () => {
    await setup()
    await userEvent.click(screen.getByRole('link', { name: 'un aviso' }))
    expect(selected()).toHaveTextContent('Fijos')
  })

  it('picks the tab of the month it goes to, without showing the one it left', async () => {
    await setup()
    let arrive: (d: MonthDetail) => void = () => {}
    vi.mocked(api.getMonth).mockReturnValue(new Promise((resolve) => { arrive = resolve }))
    await userEvent.click(screen.getByRole('link', { name: 'otro mes' }))
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
    await act(async () => arrive(monthDetail({ month: { id: 2, year: 2026, month: 11, savingsBase: 0 } })))
    expect(selected()).toHaveTextContent('Fijos')
  })

  it('keeps the sheet until the saved month is back, so no old entry can be opened', async () => {
    await setup(monthDetail(), { state: { tab: 'fijos' } })
    let arrive: (d: MonthDetail) => void = () => {}
    vi.mocked(api.getMonth).mockReturnValue(new Promise((resolve) => { arrive = resolve }))
    await openRow(/Arriendo/)
    await userEvent.click(sheet('Arriendo').getByRole('button', { name: /Marcar como pagado/ }))
    expect(screen.getByRole('dialog', { name: 'Arriendo' })).toBeInTheDocument()
    await act(async () => arrive(monthDetail({ fixed: [fixed({ status: 'Pagado' })] })))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('brings an open sheet up to date when an undo arrives', async () => {
    await setup(monthDetail({ fixed: [fixed({ status: 'Pagado' })] }), { state: { tab: 'fijos' } })
    await openRow(/Arriendo/)
    await userEvent.click(sheet('Arriendo').getByRole('button', { name: 'Volver a pendiente' }))
    let arrive: (d: MonthDetail) => void = () => {}
    vi.mocked(api.getMonth).mockReturnValue(new Promise((resolve) => { arrive = resolve }))
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    await openRow(/Arriendo/)
    await act(async () => arrive(monthDetail({ fixed: [fixed({ amount: 900_000 })] })))
    expect(sheet('Arriendo').getByRole('button', { name: /Marcar como pagado/ })).toHaveTextContent(money(900_000))
    expect(sheet('Arriendo').getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
  })

  it('moves between tabs with the arrow keys, around both ends', async () => {
    await setup()
    tab('Día a día').focus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(tab('Ahorro')).toHaveFocus()
    expect(selected()).toHaveTextContent('Ahorro')
    await userEvent.keyboard('{ArrowRight}a')
    expect(selected()).toHaveTextContent('Día a día')
  })

  it('shows each entry with its status as a label, not as a control', async () => {
    await setup(monthDetail({
      fixed: [
        fixed({ id: 1, dueDate: '2026-12-09' }), fixed({ id: 2, concept: 'Luz', dueDate: '2026-12-10' }),
        fixed({ id: 3, concept: 'Agua', dueDate: '2026-12-11' }), fixed({ id: 4, concept: 'Gas', dueDate: '2026-12-13' }),
        fixed({ id: 5, concept: 'Gym', category: '', dueDate: '2026-12-28' }),
      ],
    }))
    await userEvent.click(tab('Fijos'))
    const panel = screen.getByRole('tabpanel')
    for (const text of ['venció hace 1 día', 'vence hoy', 'vence mañana', 'vence en 3 días', 'Sin categoría · 28 dic']) {
      expect(panel).toHaveTextContent(text)
    }
    expect(within(panel).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(panel).getAllByRole('button')).toHaveLength(5)
  })

  it('marks an expense paid from its sheet, with the amount on the button, and takes it back', async () => {
    await setup()
    await userEvent.click(tab('Fijos'))
    await openRow(/Arriendo/)
    await userEvent.click(sheet('Arriendo').getByRole('button', { name: /Marcar como pagado/ }))
    expect(api.saveFixed).toHaveBeenCalledWith(fixed({ status: 'Pagado' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Arriendo: Pagado')
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(api.saveFixed).toHaveBeenLastCalledWith(fixed())
    expect(api.getMonth).toHaveBeenCalledTimes(3)
  })

  it('offers only to go back to pending once an expense is no longer pending', async () => {
    await setup(monthDetail({ fixed: [fixed({ status: 'Pagado' })] }))
    await userEvent.click(tab('Fijos'))
    await openRow(/Arriendo/)
    expect(sheet('Arriendo').queryByRole('button', { name: /Marcar como/ })).not.toBeInTheDocument()
    await userEvent.click(sheet('Arriendo').getByRole('button', { name: 'Volver a pendiente' }))
    expect(api.saveFixed).toHaveBeenCalledWith(fixed({ status: 'Pendiente' }))
  })

  it('marks an income received or not applicable', async () => {
    await setup()
    await userEvent.click(tab('Ingresos'))
    await openRow(/Salario 1/)
    await userEvent.click(sheet('Salario 1').getByRole('button', { name: /Marcar como recibido/ }))
    expect(api.saveIncome).toHaveBeenLastCalledWith(income({ status: 'Recibido' }))
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(api.saveIncome).toHaveBeenLastCalledWith(income())
    await openRow(/Salario 1/)
    await userEvent.click(sheet('Salario 1').getByRole('button', { name: 'No aplica este mes' }))
    expect(api.saveIncome).toHaveBeenLastCalledWith(income({ status: 'N/A' }))
  })

  it('hides the undo bar after a while', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 10, 12))
    await setup(monthDetail(), { state: { tab: 'fijos' } })
    await openRow(/Arriendo/)
    await userEvent.click(sheet('Arriendo').getByRole('button', { name: /Marcar como pagado/ }))
    await act(async () => { await vi.advanceTimersByTimeAsync(TOAST_MS) })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('says why undoing failed', async () => {
    await setup(monthDetail(), { state: { tab: 'fijos' } })
    await openRow(/Arriendo/)
    await userEvent.click(sheet('Arriendo').getByRole('button', { name: /Marcar como pagado/ }))
    vi.mocked(api.saveFixed).mockRejectedValueOnce(new Error('sin conexión'))
    await userEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(screen.getByRole('alert')).toHaveTextContent('sin conexión')
  })

  it('keeps the sheet open and says why when saving fails', async () => {
    vi.mocked(api.saveFixed).mockRejectedValueOnce(new Error('el mes está cerrado'))
    await setup(monthDetail(), { state: { tab: 'fijos' } })
    await openRow(/Arriendo/)
    await userEvent.click(sheet('Arriendo').getByRole('button', { name: /Marcar como pagado/ }))
    expect(sheet('Arriendo').getByRole('alert')).toHaveTextContent('el mes está cerrado')
    await userEvent.click(sheet('Arriendo').getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('edits the amount and date of an entry', async () => {
    await setup(monthDetail(), { state: { tab: 'fijos' } })
    await openRow(/Arriendo/)
    const save = sheet('Arriendo').getByRole('button', { name: 'Guardar cambios' })
    expect(save).toBeDisabled()
    await userEvent.clear(sheet('Arriendo').getByLabelText('Monto'))
    await userEvent.type(sheet('Arriendo').getByLabelText('Monto'), '1600000')
    fireEvent.change(sheet('Arriendo').getByLabelText('Fecha'), { target: { value: '2026-12-20' } })
    await userEvent.click(save)
    expect(api.saveFixed).toHaveBeenCalledWith(fixed({ amount: 1_600_000, dueDate: '2026-12-20' }))
  })

  it.each([
    ['fijos', /Arriendo/, 'Arriendo', () => api.deleteFixed],
    ['ingresos', /Salario 1/, 'Salario 1', () => api.deleteIncome],
    ['dia', /Mercado/, 'Mercado', () => api.deleteVariable],
  ] as const)('deletes from %s only after asking', async (from, row, name, deletion) => {
    await setup(monthDetail(), { state: { tab: from } })
    await openRow(row)
    await userEvent.click(sheet(name).getByRole('button', { name: 'Eliminar' }))
    await userEvent.click(sheet('Confirmar eliminación').getByRole('button', { name: 'Cancelar' }))
    expect(deletion()).not.toHaveBeenCalled()
    await userEvent.click(sheet(name).getByRole('button', { name: 'Eliminar' }))
    await userEvent.click(sheet('Confirmar eliminación').getByRole('button', { name: 'Eliminar' }))
    expect(deletion()).toHaveBeenCalledWith(1)
  })

  it('lists daily expenses newest first and tells what was left after each', async () => {
    await setup(monthDetail({
      variable: [variable({ id: 1, concept: 'Mercado', date: '2026-12-02', amount: 300_000 }), variable({ id: 2, concept: 'Taxi', date: '2026-12-08', amount: 100_000 })],
      summary: summary({ presupuestoFondo: 1_000_000 }),
    }))
    const rows = within(screen.getByRole('tabpanel')).getAllByRole('button')
    expect(rows.map((r) => r.textContent)).toEqual([expect.stringContaining('Taxi'), expect.stringContaining('Mercado')])
    await userEvent.click(rows[0])
    expect(sheet('Taxi').getByText('Disponible después de este gasto').nextElementSibling).toHaveTextContent(money(600_000))
    await userEvent.type(sheet('Taxi').getByLabelText('Monto'), '1')
    await userEvent.click(sheet('Taxi').getByRole('button', { name: 'Guardar cambios' }))
    expect(api.saveVariable).toHaveBeenCalled()
  })

  it('warns about a fast pace, and about going over once something is spent', async () => {
    const over = monthDetail({ summary: summary({ presupuestoFondo: 1_000_000, gastadoFondo: 1_200_000, disponibleFondo: -200_000 }) })
    await setup(over)
    expect(screen.getByText(/Ritmo de gasto alto/)).toBeInTheDocument()
    expect(screen.getByText('Excedido')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Agregar gasto' }))
    await userEvent.type(sheet('Nuevo gasto').getByLabelText('Concepto'), 'Cine')
    await userEvent.click(sheet('Nuevo gasto').getByRole('button', { name: 'Guardar' }))
    expect(api.saveVariable).toHaveBeenCalledWith(expect.objectContaining({ monthId: 1, concept: 'Cine' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Superaste el presupuesto')
    await userEvent.click(screen.getByRole('button', { name: 'Entendido' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    ['Fijos', 'Agregar gasto fijo', 'Nuevo gasto fijo', 'Concepto', () => api.saveFixed],
    ['Ingresos', 'Agregar ingreso', 'Nuevo ingreso', 'Fuente', () => api.saveIncome],
  ] as const)('has one add button on %s that follows the tab', async (name, button, title, field, saving) => {
    await setup()
    await userEvent.click(tab(name))
    await userEvent.click(screen.getByRole('button', { name: button }))
    await userEvent.type(sheet(title).getByLabelText(field), 'Nuevo')
    await userEvent.click(sheet(title).getByRole('button', { name: 'Guardar' }))
    expect(saving()).toHaveBeenCalledWith(expect.objectContaining({ monthId: 1, status: 'Pendiente' }))
  })

  it('says when a tab has nothing', async () => {
    await setup(monthDetail({ fixed: [], incomes: [], variable: [] }))
    expect(screen.getByText('Sin gastos registrados este mes.')).toBeInTheDocument()
    await userEvent.click(tab('Fijos'))
    expect(screen.getByText('Sin gastos fijos este mes.')).toBeInTheDocument()
    await userEvent.click(tab('Ingresos'))
    expect(screen.getByText('Sin ingresos este mes.')).toBeInTheDocument()
  })

  it.each([
    ['ahorro fijo', 'Ahorro fijo', { savingsBase: 900_000 }],
    ['meta', 'Meta de ahorro', { savingsGoal: 900_000 }],
  ])('changes the %s from a sheet that says what it affects', async (what, title, changes) => {
    vi.mocked(api.setSavings).mockRejectedValueOnce(new Error('pasa del máximo')).mockResolvedValue(monthDetail())
    await setup()
    await userEvent.click(tab('Ahorro'))
    expect(screen.queryByRole('button', { name: /^Agregar/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: `Cambiar ${what}` }))
    await userEvent.clear(sheet(title).getByLabelText('Monto'))
    await userEvent.type(sheet(title).getByLabelText('Monto'), '900000')
    await userEvent.click(sheet(title).getByRole('button', { name: 'Guardar' }))
    expect(sheet(title).getByRole('alert')).toHaveTextContent('pasa del máximo')
    await userEvent.click(sheet(title).getByRole('button', { name: 'Guardar' }))
    expect(api.setSavings).toHaveBeenLastCalledWith(1, changes)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('tells how far the savings are from the goal', async () => {
    await setup(monthDetail({ summary: summary({ metaAhorro: 0, ahorroFijo: 100_000, ahorroPlaneado: 500_000 }) }))
    await userEvent.click(tab('Ahorro'))
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Sin definir')
    expect(screen.getByRole('tabpanel')).toHaveTextContent('El ahorro fijo bajó')
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('says how much is left over once the goal is reached', async () => {
    await setup(monthDetail({ summary: summary({ metaAhorro: 500_000, ahorroPosible: 700_000 }) }))
    await userEvent.click(tab('Ahorro'))
    expect(screen.getByRole('tabpanel')).toHaveTextContent(/alcanzas la meta y te sobran .*200\.000/)
  })

  it('closes the month from the end of the page', async () => {
    await setup()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar mes' }))
    expect(screen.getByRole('dialog', { name: 'Cerrar mes' })).toBeInTheDocument()
  })

  it('shows a closed month without any way to change it, and reopens it', async () => {
    const report = { summary: summary(), destination: 'Ahorro' as const, ahorroBase: 0, ahorroCierre: 0, ahorroMeta: 0, pendingIncomes: [] }
    vi.mocked(api.reopenMonth).mockResolvedValue(monthDetail())
    await setup(monthDetail({ month: CLOSED, report }))
    expect(screen.getByRole('status')).toHaveTextContent('Mes cerrado el 2026-12-31')
    expect(screen.getByRole('region', { name: 'Reporte de cierre' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Agregar/ })).not.toBeInTheDocument()
    await userEvent.click(tab('Ahorro'))
    expect(screen.queryByRole('button', { name: /^Cambiar/ })).not.toBeInTheDocument()
    await userEvent.click(tab('Fijos'))
    await openRow(/Arriendo/)
    expect(sheet('Arriendo').getByText('3 dic 2026')).toBeInTheDocument()
    expect(sheet('Arriendo').getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Cerrar'])
    await userEvent.click(sheet('Arriendo').getByRole('button', { name: 'Cerrar' }))
    await userEvent.click(screen.getByRole('button', { name: 'Reabrir mes' }))
    expect(api.reopenMonth).toHaveBeenCalledWith(1)
  })

  it('offers no changes on a view-only board', async () => {
    await setup(monthDetail(), { readOnly: true })
    expect(screen.queryByRole('button', { name: /^Agregar|Cerrar mes/ })).not.toBeInTheDocument()
    await openRow(/Mercado/)
    expect(sheet('Mercado').queryByRole('button', { name: 'Eliminar' })).not.toBeInTheDocument()
    expect(sheet('Mercado').queryByLabelText('Monto')).not.toBeInTheDocument()
  })
})
