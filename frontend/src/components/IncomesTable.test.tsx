import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { income, summary } from '../test/fixtures'
import { money as formatCOP, moneyValue } from '../test/format'
import IncomesTable from './IncomesTable'

vi.mock('../api', () => ({ api: { saveIncome: vi.fn(), deleteIncome: vi.fn() } }))

const onChange = vi.fn()
const rows = [income(), income({ id: 2, source: 'Arriendo (ingreso)', amount: 2_200_000, status: 'Recibido' })]

const setup = () => render(<IncomesTable monthId={1} rows={rows} summary={summary()} onChange={onChange} />)
const rowOf = (source: string) => screen.getByText(source).closest('tr') as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.saveIncome).mockResolvedValue(undefined)
  vi.mocked(api.deleteIncome).mockResolvedValue(undefined)
})

describe('IncomesTable', () => {
  it('lists incomes with amount and status', () => {
    setup()
    expect(within(rowOf('Salario 1')).getByLabelText('Monto')).toHaveValue(moneyValue(4_000_000))
    expect(within(rowOf('Arriendo (ingreso)')).getByLabelText('Estado')).toHaveValue('Recibido')
  })

  it('shows expected and received totals from the backend summary', () => {
    setup()
    const foot = screen.getByText('Total ingresos').closest('tr') as HTMLElement
    expect(foot).toHaveTextContent(formatCOP(16_200_000))
    expect(foot).toHaveTextContent(`${formatCOP(4_000_000)} recibidos`)
  })

  it('saves an edited amount through Guardar', async () => {
    setup()
    const row = rowOf('Salario 1')
    expect(within(row).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
    fireEvent.change(within(row).getByLabelText('Monto'), { target: { value: '7500000' } })
    await userEvent.click(within(row).getByRole('button', { name: 'Guardar' }))
    expect(api.saveIncome).toHaveBeenCalledWith(expect.objectContaining({ id: 1, amount: 7_500_000, status: 'Pendiente' }))
    await waitFor(() => expect(onChange).toHaveBeenCalled())
  })

  it('keeps an unsaved amount edit when the status changes', async () => {
    setup()
    const row = rowOf('Salario 1')
    fireEvent.change(within(row).getByLabelText('Monto'), { target: { value: '7100000' } })
    await userEvent.selectOptions(within(row).getByLabelText('Estado'), 'Recibido')
    expect(api.saveIncome).toHaveBeenCalledWith(expect.objectContaining({ id: 1, amount: 7_100_000, status: 'Recibido' }))
  })

  it('deletes a row', async () => {
    setup()
    await userEvent.click(within(rowOf('Arriendo (ingreso)')).getByRole('button', { name: 'Eliminar' }))
    expect(api.deleteIncome).toHaveBeenCalledWith(2)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
  })

  describe('add dialog', () => {
    const open = async () => {
      setup()
      await userEvent.click(screen.getByRole('button', { name: 'Agregar ingreso' }))
      return within(screen.getByRole('dialog', { name: 'Nuevo ingreso' }))
    }

    it('has no inline form until the button is pressed', () => {
      setup()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Fuente')).not.toBeInTheDocument()
    })

    it('opens a dialog that names the kind of income, without date or category', async () => {
      const dlg = await open()
      expect(dlg.getByLabelText('Fuente')).toBeInTheDocument()
      expect(dlg.queryByLabelText('Fecha')).not.toBeInTheDocument()
      expect(dlg.queryByLabelText('Categoría')).not.toBeInTheDocument()
    })

    it('creates a Pendiente income and refreshes', async () => {
      const dlg = await open()
      fireEvent.change(dlg.getByLabelText('Fuente'), { target: { value: 'Bono' } })
      fireEvent.change(dlg.getByLabelText('Monto'), { target: { value: '500000' } })
      await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))

      expect(api.saveIncome).toHaveBeenCalledWith({ monthId: 1, source: 'Bono', amount: 500_000, status: 'Pendiente' })
      await waitFor(() => expect(onChange).toHaveBeenCalled())
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('closes without saving on Cancelar', async () => {
      const dlg = await open()
      await userEvent.click(dlg.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(api.saveIncome).not.toHaveBeenCalled()
    })
  })
})
