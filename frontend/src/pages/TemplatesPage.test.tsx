import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type FixedTemplate, type IncomeTemplate } from '../api'
import { moneyValue } from '../test/format'
import TemplatesPage from './TemplatesPage'
import { stubScreen } from '../test/screen'
import { act } from '@testing-library/react'

vi.mock('../api', () => ({
  api: {
    listFixedTemplates: vi.fn(), listIncomeTemplates: vi.fn(),
    saveFixedTemplate: vi.fn(), deleteFixedTemplate: vi.fn(),
    saveIncomeTemplate: vi.fn(), deleteIncomeTemplate: vi.fn(),
    getFundSettings: vi.fn(), saveFundSettings: vi.fn(),
    getSavingsSettings: vi.fn(), saveSavingsSettings: vi.fn(),
  },
}))

const FIXED: FixedTemplate[] = [{ id: 1, category: 'Vivienda', concept: 'Arriendo', dueDay: 3, defaultAmount: 1_500_000, active: true }]
const INCOMES: IncomeTemplate[] = [{ id: 7, source: 'Salario 1', defaultAmount: 4_000_000, active: true }]

const rowWith = (text: string) => screen.getByDisplayValue(text).closest('tr') as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.listFixedTemplates).mockResolvedValue(FIXED)
  vi.mocked(api.listIncomeTemplates).mockResolvedValue(INCOMES)
  vi.mocked(api.getFundSettings).mockResolvedValue({ frequency: 'Quincenal', aporte1: 1_650_000, aporte2: 1_500_000 })
  vi.mocked(api.saveFundSettings).mockResolvedValue(undefined as never)
  vi.mocked(api.getSavingsSettings).mockResolvedValue({ defaultBase: 500_000, goal: 5_000_000 })
  vi.mocked(api.saveSavingsSettings).mockResolvedValue({ defaultBase: 0, goal: 0 })
  for (const fn of [api.saveFixedTemplate, api.saveIncomeTemplate, api.deleteFixedTemplate, api.deleteIncomeTemplate]) {
    vi.mocked(fn).mockResolvedValue(undefined as never)
  }
})

describe('TemplatesPage', () => {
  describe('Ahorro plantilla', () => {
    it('shows the default starting amount and the goal', async () => {
      render(<TemplatesPage />)
      expect(await screen.findByLabelText('Ahorro fijo por defecto')).toHaveValue(moneyValue(500_000))
      expect(screen.getByLabelText('Meta de ahorro')).toHaveValue(moneyValue(5_000_000))
    })

    it('saves the edited values', async () => {
      render(<TemplatesPage />)
      fireEvent.change(await screen.findByLabelText('Ahorro fijo por defecto'), { target: { value: '800000' } })
      fireEvent.change(screen.getByLabelText('Meta de ahorro'), { target: { value: '9000000' } })
      await userEvent.click(screen.getByRole('button', { name: 'Guardar ahorro' }))
      expect(api.saveSavingsSettings).toHaveBeenCalledWith({ defaultBase: 800_000, goal: 9_000_000 })
    })

    it('shows the error when saving fails', async () => {
      vi.mocked(api.saveSavingsSettings).mockRejectedValue(new Error('negativo'))
      render(<TemplatesPage />)
      await userEvent.click(await screen.findByRole('button', { name: 'Guardar ahorro' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Error: negativo')
    })
  })

  it('explains that recurring items are copied to new months', async () => {
    render(<TemplatesPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'Plan Mensual' })).toBeInTheDocument()
    expect(screen.getByText(/se copian a cada mes nuevo/)).toBeInTheDocument()
    await screen.findByDisplayValue('Arriendo')
  })

  it('lists fixed and income plantillas', async () => {
    render(<TemplatesPage />)
    const fixed = within(await screen.findByDisplayValue('Arriendo').then((e) => e.closest('tr') as HTMLElement))
    expect(fixed.getByLabelText('Día')).toHaveValue('3')
    expect(fixed.getByLabelText('Monto')).toHaveValue(moneyValue(1_500_000))
    expect(fixed.getByLabelText('Activo')).toBeChecked()
    expect(within(rowWith('Salario 1')).getByLabelText('Monto')).toHaveValue(moneyValue(4_000_000))
    expect(api.listFixedTemplates).toHaveBeenCalledTimes(1)
    expect(api.listIncomeTemplates).toHaveBeenCalledTimes(1)
  })

  describe('fixed rows', () => {
    it('saves an edited plantilla and reloads', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo')
      const row = within(rowWith('Arriendo'))
      expect(row.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()

      fireEvent.change(row.getByLabelText('Monto'), { target: { value: '3600000' } })
      await userEvent.click(row.getByRole('button', { name: 'Guardar' }))

      expect(api.saveFixedTemplate).toHaveBeenCalledWith({ ...FIXED[0], defaultAmount: 3_600_000 })
      await waitFor(() => expect(api.listFixedTemplates).toHaveBeenCalledTimes(2))
    })

    it('can deactivate a plantilla', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo')
      const row = within(rowWith('Arriendo'))
      await userEvent.click(row.getByLabelText('Activo'))
      await userEvent.click(row.getByRole('button', { name: 'Guardar' }))
      expect(api.saveFixedTemplate).toHaveBeenCalledWith({ ...FIXED[0], active: false })
    })

    it('changes the category from the list, with Mercado in it', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo')
      const row = within(rowWith('Arriendo'))
      expect(row.getByLabelText('Categoría')).toHaveValue('Vivienda')
      await userEvent.selectOptions(row.getByLabelText('Categoría'), 'Mercado')
      await userEvent.click(row.getByRole('button', { name: 'Guardar' }))
      expect(api.saveFixedTemplate).toHaveBeenCalledWith({ ...FIXED[0], category: 'Mercado' })
    })

    it('deletes a plantilla', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo')
      await userEvent.click(within(rowWith('Arriendo')).getByRole('button', { name: 'Eliminar' }))
      expect(api.deleteFixedTemplate).toHaveBeenCalledWith(1)
    })

    it('adds a plantilla through the dialog and reloads', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo')
      expect(screen.queryByPlaceholderText('Concepto')).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Agregar gasto fijo' }))
      const dlg = within(screen.getByRole('dialog', { name: 'Nuevo gasto fijo' }))
      await userEvent.selectOptions(dlg.getByLabelText('Categoría'), 'Salud')
      fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: 'Plan Complementario' } })
      fireEvent.change(dlg.getByLabelText('Día'), { target: { value: '20' } })
      fireEvent.change(dlg.getByLabelText('Monto'), { target: { value: '720000' } })
      await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))

      expect(api.saveFixedTemplate).toHaveBeenCalledWith({
        category: 'Salud', concept: 'Plan Complementario', dueDay: 20, defaultAmount: 720_000, active: true,
      })
      await waitFor(() => expect(api.listFixedTemplates).toHaveBeenCalledTimes(2))
    })

    it('requires a concept', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo')
      await userEvent.click(screen.getByRole('button', { name: 'Agregar gasto fijo' }))
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Guardar' }))
      expect(api.saveFixedTemplate).not.toHaveBeenCalled()
    })
  })

  describe('income rows', () => {
    it('saves an edited income source', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Salario 1')
      const row = within(rowWith('Salario 1'))
      fireEvent.change(row.getByLabelText('Monto'), { target: { value: '7500000' } })
      await userEvent.click(row.getByRole('button', { name: 'Guardar' }))
      expect(api.saveIncomeTemplate).toHaveBeenCalledWith({ ...INCOMES[0], defaultAmount: 7_500_000 })
    })

    it('deletes an income source', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Salario 1')
      await userEvent.click(within(rowWith('Salario 1')).getByRole('button', { name: 'Eliminar' }))
      expect(api.deleteIncomeTemplate).toHaveBeenCalledWith(7)
    })

    it('adds an income source through the dialog and reloads', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Salario 1')
      await userEvent.click(screen.getByRole('button', { name: 'Agregar ingreso' }))
      const dlg = within(screen.getByRole('dialog', { name: 'Nueva fuente de ingreso' }))
      expect(dlg.queryByLabelText('Día')).not.toBeInTheDocument()
      fireEvent.change(dlg.getByLabelText('Fuente'), { target: { value: 'Bono' } })
      fireEvent.change(dlg.getByLabelText('Monto'), { target: { value: '500000' } })
      await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))

      expect(api.saveIncomeTemplate).toHaveBeenCalledWith({ source: 'Bono', defaultAmount: 500_000, active: true })
      await waitFor(() => expect(api.listIncomeTemplates).toHaveBeenCalledTimes(2))
    })
  })

  describe('Presupuesto para Gastos del día a día', () => {
    const section = async () => within(await screen.findByRole('region', { name: 'Presupuesto para Gastos del día a día' }))

    it('shows the default frequency and aportes, and says what the budget is for', async () => {
      render(<TemplatesPage />)
      const sec = await section()
      await waitFor(() => expect(sec.getByLabelText('Presupuesto quincena 1')).toHaveValue(moneyValue(1_650_000)))
      expect(sec.getByLabelText('Frecuencia')).toHaveValue('Quincenal')
      expect(sec.getByLabelText('Presupuesto quincena 2')).toHaveValue(moneyValue(1_500_000))
      expect(sec.getByText(/presupuesto disponible para Gastos del día a día/i)).toBeInTheDocument()
    })

    it('asks for a single monthly aporte when the frequency is Mensual', async () => {
      render(<TemplatesPage />)
      const sec = await section()
      await userEvent.selectOptions(await sec.findByLabelText('Frecuencia'), 'Mensual')
      expect(sec.getByLabelText('Presupuesto')).toBeInTheDocument()
      expect(sec.queryByLabelText('Presupuesto quincena 2')).not.toBeInTheDocument()
    })

    it('saves the edited plantilla', async () => {
      render(<TemplatesPage />)
      const sec = await section()
      await userEvent.selectOptions(await sec.findByLabelText('Frecuencia'), 'Mensual')
      fireEvent.change(sec.getByLabelText('Presupuesto'), { target: { value: '3000000' } })
      await userEvent.click(sec.getByRole('button', { name: 'Guardar presupuesto' }))
      expect(api.saveFundSettings).toHaveBeenCalledWith({ frequency: 'Mensual', aporte1: 3_000_000, aporte2: 1_500_000 })
    })

    it('shows an error when saving fails', async () => {
      vi.mocked(api.saveFundSettings).mockRejectedValue(new Error('aportes inválidos'))
      render(<TemplatesPage />)
      const sec = await section()
      await userEvent.click(await sec.findByRole('button', { name: 'Guardar presupuesto' }))
      expect(await sec.findByRole('alert')).toHaveTextContent('aportes inválidos')
    })
  })
})

describe('TemplatesPage when the screen changes width', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps the chosen tab and a half-filled add sheet', async () => {
    const device = stubScreen(true)
    render(<TemplatesPage />)
    await userEvent.click(await screen.findByRole('tab', { name: 'Fijos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Agregar gasto fijo' }))
    await userEvent.type(screen.getByLabelText('Concepto'), 'Gimnasio')

    act(() => device.set(false))
    expect(screen.getByLabelText('Concepto')).toHaveValue('Gimnasio')

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    act(() => device.set(true))
    expect(screen.getByRole('tab', { name: 'Fijos' })).toHaveAttribute('aria-selected', 'true')
  })
})

describe('TemplatesPage with a debt', () => {
  it('shows its cuota without anything to edit', async () => {
    vi.mocked(api.listFixedTemplates).mockResolvedValue([{ id: 0, debtId: 9, category: 'Deudas', concept: 'Carro', dueDay: 15, defaultAmount: 640_000, active: true }])
    render(<MemoryRouter><TemplatesPage /></MemoryRouter>)
    const row = within((await screen.findByText('Carro')).closest('tr') as HTMLElement)
    expect(row.queryByRole('textbox')).not.toBeInTheDocument()
    expect(row.queryByRole('button')).not.toBeInTheDocument()
    expect(row.getByRole('link', { name: 'Se cambia en Deudas' })).toBeInTheDocument()
    expect(row.getByRole('slider', { name: 'Día' })).toBeDisabled()
    expect(row.getByRole('slider', { name: 'Día' })).toHaveValue('15')
    expect(row.getByRole('checkbox', { name: 'Activo' })).toBeDisabled()
  })
})
