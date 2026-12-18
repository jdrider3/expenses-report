import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type FixedTemplate, type IncomeTemplate } from '../api'
import { useAuth } from '../auth'
import { account, monthDetail } from '../test/fixtures'
import { TourProvider } from '../ui/tour'
import MonthPage from './MonthPage'
import MonthsPage from './MonthsPage'
import TemplatesPage from './TemplatesPage'

vi.mock('../auth', () => ({ useAuth: vi.fn() }))
vi.mock('../api', () => ({
  api: {
    listFixedTemplates: vi.fn(), listIncomeTemplates: vi.fn(), saveFixedTemplate: vi.fn(), saveIncomeTemplate: vi.fn(),
    deleteFixedTemplate: vi.fn(), deleteIncomeTemplate: vi.fn(),
    getFundSettings: vi.fn(), saveFundSettings: vi.fn(), getSavingsSettings: vi.fn(), saveSavingsSettings: vi.fn(),
    listMonths: vi.fn(), createMonth: vi.fn(), deleteMonth: vi.fn(), getMonth: vi.fn(),
  },
}))

const setTourDone = vi.fn()
// The step is kept per account: the fixture account has id 2.
const TOUR_KEY = 'finanzas.tour.2'
const guide = () => screen.getByRole('dialog', { name: /^Guía:/ })
const inGuide = () => within(guide())
const next = () => userEvent.click(inGuide().getByRole('button', { name: /^(Siguiente|Crear mi primer mes|Entendido)$/ }))

function setup(path = '/tableros/1', { tourDone = false, eligible = true, userId = 2 } = {}) {
  vi.mocked(useAuth).mockReturnValue({ user: account({ tourDone, id: userId }), setTourDone } as unknown as ReturnType<typeof useAuth>)
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/tableros/:boardId" element={<TourProvider eligible={eligible}><Outlet /></TourProvider>}>
          <Route index element={<MonthsPage />} />
          <Route path="plantillas" element={<TemplatesPage />} />
          <Route path="meses/:id" element={<MonthPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

// What the server holds, so a saved row shows up when the page asks again.
let fixed: FixedTemplate[]
let incomes: IncomeTemplate[]

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  fixed = []
  incomes = []
  vi.mocked(api.listMonths).mockResolvedValue([])
  vi.mocked(api.listFixedTemplates).mockImplementation(async () => fixed)
  vi.mocked(api.listIncomeTemplates).mockImplementation(async () => incomes)
  vi.mocked(api.saveIncomeTemplate).mockImplementation(async (t) => { incomes = [...incomes, { id: incomes.length + 1, ...t } as IncomeTemplate]; return undefined as never })
  vi.mocked(api.saveFixedTemplate).mockImplementation(async (t) => { fixed = [...fixed, { id: fixed.length + 1, ...t } as FixedTemplate]; return undefined as never })
  vi.mocked(api.getFundSettings).mockResolvedValue({ frequency: 'Quincenal', aporte1: 0, aporte2: 0 })
  vi.mocked(api.saveFundSettings).mockResolvedValue(undefined as never)
  vi.mocked(api.getSavingsSettings).mockResolvedValue({ defaultBase: 0, goal: 0 })
  vi.mocked(api.saveSavingsSettings).mockResolvedValue({ defaultBase: 0, goal: 0 })
  vi.mocked(api.createMonth).mockResolvedValue(monthDetail())
  vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
  setTourDone.mockResolvedValue(undefined)
})

describe('the first-run guide: when it opens', () => {
  it('starts at Plan Mensual when the board has no months and the guide was never closed', async () => {
    setup()
    expect(await screen.findByRole('dialog', { name: 'Guía: Tus ingresos' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Plan Mensual' })).toBeInTheDocument()
  })

  it('does not start when the board already has months', async () => {
    vi.mocked(api.listMonths).mockResolvedValue([{ id: 1, year: 2026, month: 12, savingsBase: 0 }])
    setup()
    expect(await screen.findByRole('link', { name: 'Diciembre 2026' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not start once it was finished or skipped', async () => {
    setup('/tableros/1', { tourDone: true })
    expect(await screen.findByText('Aún no hay meses. Crea el primero arriba.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not start in a board that is not the user\'s own', async () => {
    setup('/tableros/1', { eligible: false })
    expect(await screen.findByText('Aún no hay meses. Crea el primero arriba.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps its place when the page is reloaded', async () => {
    sessionStorage.setItem(TOUR_KEY, '2')
    setup('/tableros/1/plantillas')
    expect(await screen.findByRole('dialog', { name: 'Guía: Presupuesto para Gastos del día a día' })).toBeInTheDocument()
  })

  it('can be brought back from Plan Mensual', async () => {
    setup('/tableros/1/plantillas', { tourDone: true })
    await userEvent.click(await screen.findByRole('button', { name: 'Ver guía de nuevo' }))
    expect(await screen.findByRole('dialog', { name: 'Guía: Tus ingresos' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver guía de nuevo' })).not.toBeInTheDocument()
  })
})

describe('the first-run guide: Plan Mensual', () => {
  it('shows the sections in the order the guide follows', async () => {
    setup('/tableros/1/plantillas', { tourDone: true })
    await screen.findByRole('heading', { level: 1, name: 'Plan Mensual' })
    const titles = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(titles).toEqual(['Fuentes de ingreso', 'Gastos fijos', 'Presupuesto para Gastos del día a día', 'Ahorro'])
  })

  it('waits for an income, and shows it in the table behind', async () => {
    setup()
    await screen.findByRole('dialog', { name: 'Guía: Tus ingresos' })
    expect(inGuide().getByRole('button', { name: 'Siguiente' })).toBeDisabled()
    expect(inGuide().getByText('Agrega al menos un ingreso para continuar.')).toBeInTheDocument()

    await userEvent.type(inGuide().getByLabelText('Fuente'), 'Salario')
    fireEvent.change(inGuide().getByLabelText('Monto'), { target: { value: '3000000' } })
    await userEvent.click(inGuide().getByRole('button', { name: 'Agregar ingreso' }))

    expect(api.saveIncomeTemplate).toHaveBeenCalledWith({ source: 'Salario', defaultAmount: 3_000_000, active: true })
    expect(await inGuide().findByText('Llevas 1 ingreso.')).toBeInTheDocument()
    expect(inGuide().getByRole('button', { name: 'Siguiente' })).toBeEnabled()
    expect(screen.getByDisplayValue('Salario')).toBeInTheDocument() // the row in the table
    expect(inGuide().getByLabelText('Fuente')).toHaveValue('') // ready for another
  })

  it('is open from the start when there are incomes already', async () => {
    incomes = [{ id: 1, source: 'Salario', defaultAmount: 1, active: true }]
    setup()
    await screen.findByRole('dialog', { name: 'Guía: Tus ingresos' })
    await waitFor(() => expect(inGuide().getByRole('button', { name: 'Siguiente' })).toBeEnabled())
  })

  it('walks through the four steps and on to creating the month', async () => {
    setup()
    await screen.findByRole('dialog', { name: 'Guía: Tus ingresos' })
    await userEvent.type(inGuide().getByLabelText('Fuente'), 'Salario')
    await userEvent.click(inGuide().getByRole('button', { name: 'Agregar ingreso' }))
    await waitFor(() => expect(inGuide().getByRole('button', { name: 'Siguiente' })).toBeEnabled())
    await next()

    // Gastos fijos: concept, category, day and amount.
    expect(await screen.findByRole('dialog', { name: 'Guía: Tus gastos fijos' })).toBeInTheDocument()
    expect(inGuide().getByRole('button', { name: 'Siguiente' })).toBeDisabled()
    await userEvent.type(inGuide().getByLabelText('Concepto'), 'Arriendo')
    await userEvent.selectOptions(inGuide().getByLabelText('Categoría'), 'Vivienda')
    fireEvent.change(inGuide().getByLabelText('Día'), { target: { value: '5' } })
    fireEvent.change(inGuide().getByLabelText('Monto'), { target: { value: '1000000' } })
    await userEvent.click(inGuide().getByRole('button', { name: 'Agregar gasto fijo' }))
    expect(api.saveFixedTemplate).toHaveBeenCalledWith({ category: 'Vivienda', concept: 'Arriendo', dueDay: 5, defaultAmount: 1_000_000, active: true })
    await waitFor(() => expect(inGuide().getByRole('button', { name: 'Siguiente' })).toBeEnabled())
    await next()

    // Presupuesto: it has to be saved, even at 0.
    expect(await screen.findByRole('dialog', { name: 'Guía: Presupuesto para Gastos del día a día' })).toBeInTheDocument()
    expect(inGuide().getByRole('button', { name: 'Siguiente' })).toBeDisabled()
    await userEvent.click(inGuide().getByRole('button', { name: 'Guardar presupuesto' }))
    expect(api.saveFundSettings).toHaveBeenCalledWith({ frequency: 'Quincenal', aporte1: 0, aporte2: 0 })
    await waitFor(() => expect(inGuide().getByRole('button', { name: 'Siguiente' })).toBeEnabled())
    await next()

    // Ahorro, then the month.
    expect(await screen.findByRole('dialog', { name: 'Guía: Tu ahorro' })).toBeInTheDocument()
    expect(inGuide().getByRole('button', { name: 'Crear mi primer mes' })).toBeDisabled()
    fireEvent.change(inGuide().getByLabelText('Ahorro fijo (guía)'), { target: { value: '300000' } })
    await userEvent.click(inGuide().getByRole('button', { name: 'Guardar ahorro' }))
    expect(api.saveSavingsSettings).toHaveBeenCalledWith({ defaultBase: 300_000, goal: 0 })
    await waitFor(() => expect(inGuide().getByRole('button', { name: 'Crear mi primer mes' })).toBeEnabled())
    await next()

    expect(await screen.findByRole('dialog', { name: 'Guía: Crea tu primer mes' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'Control de gastos e ingresos' })).toBeInTheDocument()
    expect(inGuide().queryByRole('button', { name: 'Siguiente' })).not.toBeInTheDocument()
  })

  it('unlocks the budget and the ahorro when they already have an amount', async () => {
    vi.mocked(api.getFundSettings).mockResolvedValue({ frequency: 'Mensual', aporte1: 2_000_000, aporte2: 0 })
    vi.mocked(api.getSavingsSettings).mockResolvedValue({ defaultBase: 0, goal: 5_000_000 })
    sessionStorage.setItem(TOUR_KEY, '2')
    setup('/tableros/1/plantillas')
    await screen.findByRole('dialog', { name: 'Guía: Presupuesto para Gastos del día a día' })
    await waitFor(() => expect(inGuide().getByRole('button', { name: 'Siguiente' })).toBeEnabled())
    await next()
    await screen.findByRole('dialog', { name: 'Guía: Tu ahorro' })
    await waitFor(() => expect(inGuide().getByRole('button', { name: 'Crear mi primer mes' })).toBeEnabled())
  })

  it('goes back a step', async () => {
    sessionStorage.setItem(TOUR_KEY, '1')
    setup('/tableros/1/plantillas')
    await screen.findByRole('dialog', { name: 'Guía: Tus gastos fijos' })
    await userEvent.click(inGuide().getByRole('button', { name: 'Atrás' }))
    expect(await screen.findByRole('dialog', { name: 'Guía: Tus ingresos' })).toBeInTheDocument()
    expect(inGuide().queryByRole('button', { name: 'Atrás' })).not.toBeInTheDocument()
  })

  it('shows an error when an entry cannot be saved, and does not unlock', async () => {
    vi.mocked(api.saveIncomeTemplate).mockRejectedValue(new Error('x'))
    setup()
    await screen.findByRole('dialog', { name: 'Guía: Tus ingresos' })
    await userEvent.type(inGuide().getByLabelText('Fuente'), 'Salario')
    await userEvent.click(inGuide().getByRole('button', { name: 'Agregar ingreso' }))
    expect(await inGuide().findByRole('alert')).toHaveTextContent('No se pudo guardar')
    expect(inGuide().getByRole('button', { name: 'Siguiente' })).toBeDisabled()
  })
})

describe('the first-run guide: one place per account', () => {
  it('does not hand the place of another account on the same tab to the next person', async () => {
    sessionStorage.setItem(TOUR_KEY, '2')
    setup('/tableros/1', { userId: 3 })
    expect(await screen.findByRole('dialog', { name: 'Guía: Tus ingresos' })).toBeInTheDocument()
    expect(sessionStorage.getItem(TOUR_KEY)).toBe('2')
    expect(sessionStorage.getItem('finanzas.tour.3')).toBe('0')
  })

  it('moves to the place of the account that signs in while the guide stays mounted', async () => {
    sessionStorage.setItem(TOUR_KEY, '2')
    sessionStorage.setItem('finanzas.tour.3', '1')
    const view = setup('/tableros/1/plantillas')
    await screen.findByRole('dialog', { name: 'Guía: Presupuesto para Gastos del día a día' })
    vi.mocked(useAuth).mockReturnValue({ user: account({ tourDone: false, id: 3 }), setTourDone } as unknown as ReturnType<typeof useAuth>)
    view.rerender(
      <MemoryRouter initialEntries={['/tableros/1/plantillas']}>
        <Routes>
          <Route path="/tableros/:boardId" element={<TourProvider eligible><Outlet /></TourProvider>}>
            <Route path="plantillas" element={<TemplatesPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('dialog', { name: 'Guía: Tus gastos fijos' })).toBeInTheDocument()
  })
})

describe('the first-run guide: creating the month and closing', () => {
  it('goes back from creating the month to the ahorro', async () => {
    sessionStorage.setItem(TOUR_KEY, '4')
    setup('/tableros/1')
    await screen.findByRole('dialog', { name: 'Guía: Crea tu primer mes' })
    await userEvent.click(inGuide().getByRole('button', { name: 'Atrás' }))
    expect(await screen.findByRole('dialog', { name: 'Guía: Tu ahorro' })).toBeInTheDocument()
  })

  it('follows the new month to its page and ends there', async () => {
    sessionStorage.setItem(TOUR_KEY, '4')
    setup('/tableros/1')
    await screen.findByRole('dialog', { name: 'Guía: Crea tu primer mes' })
    await userEvent.click(screen.getByRole('button', { name: 'Crear' }))
    expect(await screen.findByRole('dialog', { name: 'Guía: Así llevas tu mes' })).toBeInTheDocument()
    expect(setTourDone).not.toHaveBeenCalled()

    await next()
    expect(setTourDone).toHaveBeenCalledWith(true)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(sessionStorage.getItem(TOUR_KEY)).toBeNull()
  })

  it('stops for good when skipped, from any step', async () => {
    setup()
    await screen.findByRole('dialog', { name: 'Guía: Tus ingresos' })
    await userEvent.click(inGuide().getByRole('button', { name: 'Saltar guía' }))
    expect(setTourDone).toHaveBeenCalledWith(true)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(sessionStorage.getItem(TOUR_KEY)).toBeNull()
    expect(screen.getByRole('button', { name: 'Ver guía de nuevo' })).toBeInTheDocument()
  })

  it('does not reopen at once when closing it could not be saved', async () => {
    setTourDone.mockRejectedValue(new Error('offline'))
    setup()
    await screen.findByRole('dialog', { name: 'Guía: Tus ingresos' })
    await userEvent.click(inGuide().getByRole('button', { name: 'Saltar guía' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.listMonths).toHaveBeenCalledTimes(1)
  })
})
