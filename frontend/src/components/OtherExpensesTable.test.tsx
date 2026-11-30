import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type VariableExpense } from '../api'
import { summary, variable } from '../test/fixtures'
import { money as formatCOP } from '../test/format'
import { today } from '../util'
import OtherExpensesTable from './OtherExpensesTable'

vi.mock('../api', () => ({ api: { saveVariable: vi.fn(), deleteVariable: vi.fn() } }))

const onChange = vi.fn()
const setup = (rows: VariableExpense[] = [variable(), variable({ id: 2, concept: 'Gasolina', category: 'Transporte', amount: 150_000 })]) =>
  render(<OtherExpensesTable monthId={1} rows={rows} summary={summary()} onChange={onChange} />)

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.saveVariable).mockResolvedValue(undefined as never)
  vi.mocked(api.deleteVariable).mockResolvedValue(undefined)
})

describe('OtherExpensesTable', () => {
  it('lists expenses with date, concept, category and amount', () => {
    setup()
    const row = screen.getByText('Mercado').closest('tr') as HTMLElement
    expect(row).toHaveTextContent('2026-12-05')
    expect(row).toHaveTextContent('Comida')
    expect(row).toHaveTextContent(formatCOP(250_000))
  })

  it('shows an empty state when there are no expenses', () => {
    setup([])
    expect(screen.getByText('Sin gastos registrados este mes.')).toBeInTheDocument()
  })

  it('shows spent, budget and available from the backend summary', () => {
    setup()
    expect(screen.getByText(/Gastado de/).closest('tr')).toHaveTextContent(`${formatCOP(3_300_000)}${formatCOP(500_000)}`)
    expect(screen.getByText('Disponible', { selector: 'td' }).closest('tr')).toHaveTextContent(formatCOP(2_800_000))
    expect(screen.getByRole('region', { name: 'Otros gastos' })).toHaveTextContent(`Disponible ${formatCOP(2_800_000)}`)
  })

  it('deletes a row', async () => {
    setup()
    await userEvent.click(within(screen.getByText('Gasolina').closest('tr') as HTMLElement).getByRole('button', { name: 'Eliminar' }))
    expect(api.deleteVariable).toHaveBeenCalledWith(2)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
  })

  describe('add dialog', () => {
    const open = async () => {
      setup()
      await userEvent.click(screen.getByRole('button', { name: 'Agregar gasto' }))
      return within(screen.getByRole('dialog', { name: 'Nuevo gasto' }))
    }

    it('has no inline form until the button is pressed', () => {
      setup()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Concepto')).not.toBeInTheDocument()
    })

    it('opens a dialog that names the kind of expense, with the date set to today', async () => {
      const dlg = await open()
      expect(dlg.getByLabelText('Fecha')).toHaveValue(today())
    })

    it('creates an expense with a predefined category and refreshes', async () => {
      const dlg = await open()
      fireEvent.change(dlg.getByLabelText('Fecha'), { target: { value: '2026-12-09' } })
      fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: 'Cine' } })
      await userEvent.selectOptions(dlg.getByLabelText('Categoría'), 'Compras')
      fireEvent.change(dlg.getByLabelText('Monto'), { target: { value: '60000' } })
      await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))

      expect(api.saveVariable).toHaveBeenCalledWith({ monthId: 1, date: '2026-12-09', concept: 'Cine', category: 'Compras', amount: 60_000 })
      await waitFor(() => expect(onChange).toHaveBeenCalled())
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('closes without saving on Cancelar', async () => {
      const dlg = await open()
      await userEvent.click(dlg.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(api.saveVariable).not.toHaveBeenCalled()
    })
  })
})
