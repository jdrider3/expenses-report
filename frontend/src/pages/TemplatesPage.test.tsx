import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type FixedTemplate, type IncomeTemplate } from '../api'
import { moneyValue } from '../test/format'
import TemplatesPage from './TemplatesPage'

vi.mock('../api', () => ({
  api: {
    listFixedTemplates: vi.fn(), listIncomeTemplates: vi.fn(),
    saveFixedTemplate: vi.fn(), deleteFixedTemplate: vi.fn(),
    saveIncomeTemplate: vi.fn(), deleteIncomeTemplate: vi.fn(),
  },
}))

const FIXED: FixedTemplate[] = [{ id: 1, category: 'Vivienda', concept: 'Arriendo Cota', dueDay: 3, defaultAmount: 3_573_400, active: true }]
const INCOMES: IncomeTemplate[] = [{ id: 7, source: 'Salario 1 - JD', defaultAmount: 7_000_000, active: true }]

const rowWith = (text: string) => screen.getByDisplayValue(text).closest('tr') as HTMLElement
const formOf = (button: string) => screen.getByRole('button', { name: button }).closest('form') as HTMLFormElement

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.listFixedTemplates).mockResolvedValue(FIXED)
  vi.mocked(api.listIncomeTemplates).mockResolvedValue(INCOMES)
  for (const fn of [api.saveFixedTemplate, api.saveIncomeTemplate, api.deleteFixedTemplate, api.deleteIncomeTemplate]) {
    vi.mocked(fn).mockResolvedValue(undefined as never)
  }
})

describe('TemplatesPage', () => {
  it('explains that recurring items are copied to new months', async () => {
    render(<TemplatesPage />)
    expect(screen.getByRole('heading', { level: 1, name: 'Gastos e ingresos recurrentes' })).toBeInTheDocument()
    expect(screen.getByText(/Se copian a cada mes nuevo/)).toBeInTheDocument()
    await screen.findByDisplayValue('Arriendo Cota')
  })

  it('lists fixed and income plantillas', async () => {
    render(<TemplatesPage />)
    const fixed = within(await screen.findByDisplayValue('Arriendo Cota').then((e) => e.closest('tr') as HTMLElement))
    expect(fixed.getByLabelText('Día')).toHaveValue(3)
    expect(fixed.getByLabelText('Monto')).toHaveValue(moneyValue(3_573_400))
    expect(fixed.getByLabelText('Activo')).toBeChecked()
    expect(within(rowWith('Salario 1 - JD')).getByLabelText('Monto')).toHaveValue(moneyValue(7_000_000))
    expect(api.listFixedTemplates).toHaveBeenCalledTimes(1)
    expect(api.listIncomeTemplates).toHaveBeenCalledTimes(1)
  })

  describe('fixed rows', () => {
    it('saves an edited plantilla and reloads', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo Cota')
      const row = within(rowWith('Arriendo Cota'))
      expect(row.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()

      fireEvent.change(row.getByLabelText('Monto'), { target: { value: '3600000' } })
      await userEvent.click(row.getByRole('button', { name: 'Guardar' }))

      expect(api.saveFixedTemplate).toHaveBeenCalledWith({ ...FIXED[0], defaultAmount: 3_600_000 })
      await waitFor(() => expect(api.listFixedTemplates).toHaveBeenCalledTimes(2))
    })

    it('can deactivate a plantilla', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo Cota')
      const row = within(rowWith('Arriendo Cota'))
      await userEvent.click(row.getByLabelText('Activo'))
      await userEvent.click(row.getByRole('button', { name: 'Guardar' }))
      expect(api.saveFixedTemplate).toHaveBeenCalledWith({ ...FIXED[0], active: false })
    })

    it('deletes a plantilla', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo Cota')
      await userEvent.click(within(rowWith('Arriendo Cota')).getByRole('button', { name: 'Eliminar' }))
      expect(api.deleteFixedTemplate).toHaveBeenCalledWith(1)
    })

    it('adds a plantilla and clears only the concept', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo Cota')
      const f = within(formOf('Agregar gasto fijo'))
      fireEvent.change(f.getByLabelText('Categoría'), { target: { value: 'Salud' } })
      fireEvent.change(f.getByLabelText('Concepto'), { target: { value: 'Plan Complementario' } })
      fireEvent.change(f.getByLabelText('Día'), { target: { value: '20' } })
      fireEvent.change(f.getByLabelText('Monto'), { target: { value: '720000' } })
      await userEvent.click(f.getByRole('button', { name: 'Agregar gasto fijo' }))

      expect(api.saveFixedTemplate).toHaveBeenCalledWith({
        category: 'Salud', concept: 'Plan Complementario', dueDay: 20, defaultAmount: 720_000, active: true,
      })
      await waitFor(() => expect(f.getByLabelText('Concepto')).toHaveValue(''))
      expect(f.getByLabelText('Categoría')).toHaveValue('Salud')
    })

    it('requires a concept', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Arriendo Cota')
      await userEvent.click(screen.getByRole('button', { name: 'Agregar gasto fijo' }))
      expect(api.saveFixedTemplate).not.toHaveBeenCalled()
    })
  })

  describe('income rows', () => {
    it('saves an edited income source', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Salario 1 - JD')
      const row = within(rowWith('Salario 1 - JD'))
      fireEvent.change(row.getByLabelText('Monto'), { target: { value: '7500000' } })
      await userEvent.click(row.getByRole('button', { name: 'Guardar' }))
      expect(api.saveIncomeTemplate).toHaveBeenCalledWith({ ...INCOMES[0], defaultAmount: 7_500_000 })
    })

    it('deletes an income source', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Salario 1 - JD')
      await userEvent.click(within(rowWith('Salario 1 - JD')).getByRole('button', { name: 'Eliminar' }))
      expect(api.deleteIncomeTemplate).toHaveBeenCalledWith(7)
    })

    it('adds an income source and clears the name', async () => {
      render(<TemplatesPage />)
      await screen.findByDisplayValue('Salario 1 - JD')
      const f = within(formOf('Agregar ingreso'))
      fireEvent.change(f.getByLabelText('Fuente'), { target: { value: 'Bono' } })
      fireEvent.change(f.getByLabelText('Monto'), { target: { value: '500000' } })
      await userEvent.click(f.getByRole('button', { name: 'Agregar ingreso' }))

      expect(api.saveIncomeTemplate).toHaveBeenCalledWith({ source: 'Bono', defaultAmount: 500_000, active: true })
      await waitFor(() => expect(f.getByLabelText('Fuente')).toHaveValue(''))
    })
  })
})
