import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../../api'
import TemplatesPage from '../../pages/TemplatesPage'
import { money } from '../../test/format'
import { stubScreen } from '../../test/screen'
import { ReadOnlyContext } from '../../ui/readOnly'
import { TourProvider } from '../../ui/tour'

vi.mock('../../auth', () => ({ useAuth: () => ({ user: { id: 1, tourDone: true }, setTourDone: vi.fn() }) }))
vi.mock('../../api', () => ({
  api: {
    listFixedTemplates: vi.fn(), listIncomeTemplates: vi.fn(), saveFixedTemplate: vi.fn(), deleteFixedTemplate: vi.fn(),
    saveIncomeTemplate: vi.fn(), deleteIncomeTemplate: vi.fn(), getFundSettings: vi.fn(), saveFundSettings: vi.fn(),
    getSavingsSettings: vi.fn(), saveSavingsSettings: vi.fn(),
  },
}))

const FIXED = { id: 1, category: 'Vivienda', concept: 'Arriendo', dueDay: 3, defaultAmount: 1_500_000, active: true }
const INCOME = { id: 7, source: 'Salario 1', defaultAmount: 4_000_000, active: false }

async function setup({ readOnly = false } = {}) {
  render(
    <MemoryRouter initialEntries={['/tableros/1/plantillas']}>
      <ReadOnlyContext.Provider value={readOnly}>
        <TourProvider eligible><TemplatesPage /></TourProvider>
      </ReadOnlyContext.Provider>
    </MemoryRouter>,
  )
  await screen.findByRole('button', { name: /Salario 1/ })
}

const tab = (name: string) => userEvent.click(screen.getByRole('tab', { name }))
const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
const sheet = (name: string) => within(screen.getByRole('dialog', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  stubScreen(true)
  vi.mocked(api.saveIncomeTemplate).mockResolvedValue(undefined as never)
  vi.mocked(api.listFixedTemplates).mockResolvedValue([FIXED])
  vi.mocked(api.listIncomeTemplates).mockResolvedValue([INCOME])
  vi.mocked(api.getFundSettings).mockResolvedValue({ frequency: 'Mensual', aporte1: 900_000, aporte2: 0 })
  vi.mocked(api.getSavingsSettings).mockResolvedValue({ defaultBase: 100_000, goal: 0 })
})
afterEach(() => vi.unstubAllGlobals())

describe('the recurring items on a phone', () => {
  it('shows one list at a time, with no tables', async () => {
    await setup()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Salario 1/ })).toHaveTextContent('Inactivo')
    expect(screen.queryByRole('button', { name: /Arriendo/ })).not.toBeInTheDocument()
    await tab('Fijos')
    expect(screen.getByRole('button', { name: /Arriendo/ })).toHaveTextContent('Vivienda · día 3')
    expect(screen.getByRole('button', { name: /Arriendo/ })).toHaveTextContent(money(1_500_000))
  })

  it('edits a fixed expense from its sheet', async () => {
    await setup()
    await tab('Fijos')
    await click(/Arriendo/)
    const save = sheet('Arriendo').getByRole('button', { name: 'Guardar cambios' })
    expect(save).toBeDisabled()
    await userEvent.type(sheet('Arriendo').getByLabelText('Concepto'), ' casa')
    await userEvent.click(sheet('Arriendo').getByLabelText(/^Activo/))
    await userEvent.click(save)
    expect(api.saveFixedTemplate).toHaveBeenCalledWith({ ...FIXED, concept: 'Arriendo casa', active: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('picks the category of a fixed expense from the list', async () => {
    await setup()
    await tab('Fijos')
    await click(/Arriendo/)
    await userEvent.selectOptions(sheet('Arriendo').getByLabelText('Categoría'), 'Mercado')
    await userEvent.click(sheet('Arriendo').getByRole('button', { name: 'Guardar cambios' }))
    expect(api.saveFixedTemplate).toHaveBeenCalledWith({ ...FIXED, category: 'Mercado' })
  })

  it('keeps the sheet and says why when saving fails', async () => {
    vi.mocked(api.saveIncomeTemplate).mockRejectedValue(new Error('nombre repetido'))
    await setup()
    await click(/Salario 1/)
    await userEvent.type(sheet('Salario 1').getByLabelText('Fuente'), '0')
    await userEvent.click(sheet('Salario 1').getByRole('button', { name: 'Guardar cambios' }))
    expect(sheet('Salario 1').getByRole('alert')).toHaveTextContent('nombre repetido')
  })

  it('deletes only after asking', async () => {
    await setup()
    await click(/Salario 1/)
    await userEvent.click(sheet('Salario 1').getByRole('button', { name: 'Eliminar' }))
    expect(api.deleteIncomeTemplate).not.toHaveBeenCalled()
    await userEvent.click(sheet('Confirmar eliminación').getByRole('button', { name: 'Eliminar' }))
    expect(api.deleteIncomeTemplate).toHaveBeenCalledWith(7)
  })

  it('has an add button that follows the tab', async () => {
    await setup()
    await click('Agregar ingreso')
    expect(screen.getByRole('dialog', { name: 'Nueva fuente de ingreso' })).toBeInTheDocument()
    await userEvent.click(sheet('Nueva fuente de ingreso').getByRole('button', { name: 'Cancelar' }))
    await tab('Fijos')
    await click('Agregar gasto fijo')
    expect(screen.getByRole('dialog', { name: 'Nuevo gasto fijo' })).toBeInTheDocument()
  })

  it('has the budget and the savings in their own tabs', async () => {
    await setup()
    await tab('Presupuesto')
    expect(screen.queryByRole('button', { name: /^Agregar/ })).not.toBeInTheDocument()
    await click('Guardar presupuesto')
    expect(api.saveFundSettings).toHaveBeenCalled()
    await tab('Ahorro')
    expect(screen.getByRole('button', { name: 'Guardar ahorro' })).toBeInTheDocument()
  })

  it('offers no changes on a view-only board', async () => {
    await setup({ readOnly: true })
    expect(screen.queryByRole('button', { name: /^Agregar/ })).not.toBeInTheDocument()
    await tab('Fijos')
    await click(/Arriendo/)
    expect(sheet('Arriendo').getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Cerrar'])
    expect(sheet('Arriendo').getByText('Vivienda')).toBeInTheDocument()
  })

  it('says it is loading, not that there is nothing', async () => {
    vi.mocked(api.listIncomeTemplates).mockReturnValue(new Promise(() => {}))
    render(<MemoryRouter><TemplatesPage /></MemoryRouter>)
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
    expect(screen.queryByText('Sin fuentes de ingreso.')).not.toBeInTheDocument()
  })

  it('says why the lists could not be loaded', async () => {
    vi.mocked(api.listIncomeTemplates).mockRejectedValue(new Error('sin conexión'))
    render(<MemoryRouter><TemplatesPage /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('sin conexión')
    expect(screen.queryByText('Sin fuentes de ingreso.')).not.toBeInTheDocument()
  })

  it('does not report a failed reload as a failed save', async () => {
    await setup()
    vi.mocked(api.listIncomeTemplates).mockRejectedValue(new Error('sin conexión'))
    await click(/Salario 1/)
    await userEvent.type(sheet('Salario 1').getByLabelText('Fuente'), '0')
    await userEvent.click(sheet('Salario 1').getByRole('button', { name: 'Guardar cambios' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('sin conexión')
  })

  it('keeps an unsaved budget while items are saved', async () => {
    await setup()
    await tab('Presupuesto')
    await userEvent.clear(screen.getByLabelText('Presupuesto', { selector: 'input' }))
    await userEvent.type(screen.getByLabelText('Presupuesto', { selector: 'input' }), '1200000')
    await tab('Ingresos')
    await click(/Salario 1/)
    await userEvent.type(sheet('Salario 1').getByLabelText('Fuente'), '0')
    await userEvent.click(sheet('Salario 1').getByRole('button', { name: 'Guardar cambios' }))
    await tab('Presupuesto')
    await click('Guardar presupuesto')
    expect(api.saveFundSettings).toHaveBeenCalledWith(expect.objectContaining({ aporte1: 1_200_000 }))
  })

  it('follows the first-run guide from tab to tab, and lights the list up', async () => {
    await setup()
    await click('Ver guía de nuevo')
    const lit = (name: string) => expect(document.querySelector('[data-tour]')).toHaveAttribute('data-tour', name)
    const selected = () => screen.getByRole('tab', { selected: true })
    lit('ingresos')
    for (const [target, label] of [['fijos', 'Fijos'], ['presupuesto', 'Presupuesto']]) {
      await click('Siguiente')
      expect(selected()).toHaveTextContent(label)
      expect(screen.getByRole('tab', { name: 'Ingresos' })).toBeDisabled()
      lit(target)
    }
  })
})

describe('PhoneTemplates with a debt', () => {
  it('leads to the debt instead of opening a sheet', async () => {
    vi.mocked(api.listFixedTemplates).mockResolvedValue([FIXED, { id: 0, debtId: 9, category: 'Deudas', concept: 'Carro', dueDay: 15, defaultAmount: 640_000, active: true }])
    await setup()
    await tab('Fijos')
    expect(screen.getByRole('link', { name: /Carro/ })).toHaveAttribute('href', expect.stringContaining('/deudas/9'))
  })
})
