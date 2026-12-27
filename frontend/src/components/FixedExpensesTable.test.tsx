import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { fixed, summary } from '../test/fixtures'
import { money as formatCOP, moneyValue } from '../test/format'
import FixedExpensesTable from './FixedExpensesTable'

vi.mock('../api', () => ({ api: { saveFixed: vi.fn(), deleteFixed: vi.fn() } }))

const onChange = vi.fn()
const rows = [fixed(), fixed({ id: 2, concept: 'Claro Hogar', category: 'Telecomunicaciones', amount: 117_430, status: 'Pagado' })]

const setup = () =>
  render(<FixedExpensesTable monthId={1} year={2026} month={12} rows={rows} summary={summary()} onChange={onChange} />)
const rowOf = (concept: string) => screen.getByText(concept).closest('tr') as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.saveFixed).mockResolvedValue(undefined)
  vi.mocked(api.deleteFixed).mockResolvedValue(undefined)
})

describe('FixedExpensesTable', () => {
  it('lists each expense with its status', () => {
    setup()
    expect(within(rowOf('Arriendo')).getByLabelText('Monto')).toHaveValue(moneyValue(1_500_000))
    expect(within(rowOf('Arriendo')).getByLabelText('Estado')).toHaveValue('Pendiente')
    expect(within(rowOf('Claro Hogar')).getByLabelText('Estado')).toHaveValue('Pagado')
  })

  it('shows totals from the backend summary, not recomputed from rows', () => {
    setup()
    const foot = screen.getByText('Total gastos').closest('tr') as HTMLElement
    expect(foot).toHaveTextContent(formatCOP(9_000_000))
    expect(foot).toHaveTextContent(`${formatCOP(3_000_000)} pagados`)
    expect(screen.getByRole('region', { name: 'Gastos fijos y personales' })).toHaveTextContent(formatCOP(9_000_000))
  })

  it('offers Guardar only after the amount or date changes, then saves the edit', async () => {
    setup()
    const row = rowOf('Arriendo')
    expect(within(row).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()

    fireEvent.change(within(row).getByLabelText('Monto'), { target: { value: '3600000' } })
    await userEvent.click(within(row).getByRole('button', { name: 'Guardar' }))

    expect(api.saveFixed).toHaveBeenCalledWith(expect.objectContaining({ id: 1, amount: 3_600_000, status: 'Pendiente' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
  })

  it('saves a changed due date', async () => {
    setup()
    const row = rowOf('Arriendo')
    fireEvent.change(within(row).getByLabelText('Fecha'), { target: { value: '2026-12-10' } })
    await userEvent.click(within(row).getByRole('button', { name: 'Guardar' }))
    expect(api.saveFixed).toHaveBeenCalledWith(expect.objectContaining({ id: 1, dueDate: '2026-12-10' }))
  })

  it('saves immediately when the status changes', async () => {
    setup()
    await userEvent.selectOptions(within(rowOf('Arriendo')).getByLabelText('Estado'), 'Pagado')
    expect(api.saveFixed).toHaveBeenCalledWith(expect.objectContaining({ id: 1, status: 'Pagado' }))
    await waitFor(() => expect(onChange).toHaveBeenCalled())
  })

  it('deletes a row', async () => {
    setup()
    await userEvent.click(within(rowOf('Claro Hogar')).getByRole('button', { name: 'Eliminar' }))
    expect(api.deleteFixed).toHaveBeenCalledWith(2)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
  })

  describe('add dialog', () => {
    const open = async () => {
      setup()
      await userEvent.click(screen.getByRole('button', { name: 'Agregar gasto' }))
      return within(screen.getByRole('dialog', { name: 'Nuevo gasto fijo' }))
    }

    it('has no inline form until the button is pressed', () => {
      setup()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Concepto')).not.toBeInTheDocument()
    })

    it('opens a dialog that names the kind of expense, with the date on the first day of the month', async () => {
      const dlg = await open()
      expect(dlg.getByLabelText('Fecha')).toHaveValue('2026-12-01')
    })

    it('creates a Pendiente expense and refreshes the month', async () => {
      const dlg = await open()
      await userEvent.selectOptions(dlg.getByLabelText('Categoría'), 'Salud')
      fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: 'Plan Complementario' } })
      fireEvent.change(dlg.getByLabelText('Monto'), { target: { value: '720000' } })
      await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))

      expect(api.saveFixed).toHaveBeenCalledWith({
        monthId: 1, category: 'Salud', concept: 'Plan Complementario', dueDate: '2026-12-01', amount: 720_000, status: 'Pendiente',
      })
      await waitFor(() => expect(onChange).toHaveBeenCalled())
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('closes without saving on Cancelar', async () => {
      const dlg = await open()
      await userEvent.click(dlg.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(api.saveFixed).not.toHaveBeenCalled()
    })
  })
})

describe('FixedExpensesTable with a cuota of a debt', () => {
  const cuota = fixed({ id: 3, concept: 'Carro', category: 'Deudas', amount: 640_000, debtId: 9 })
  const show = () => {
    render(
      <MemoryRouter>
        <FixedExpensesTable monthId={1} year={2026} month={12} rows={[cuota]} summary={summary()} onChange={onChange} />
      </MemoryRouter>,
    )
    return within(screen.getByText('Carro').closest('tr') as HTMLElement)
  }

  it('lets only the status change, and points to the debt', () => {
    const row = show()
    expect(row.queryByLabelText('Monto')).not.toBeInTheDocument()
    expect(row.queryByLabelText('Fecha')).not.toBeInTheDocument()
    expect(row.getByLabelText('Fecha de la cuota')).toHaveAttribute('type', 'date')
    expect(row.getByLabelText('Fecha de la cuota')).toHaveValue('2026-12-03')
    expect(row.getByLabelText('Fecha de la cuota')).toHaveAttribute('readonly')
    expect(row.queryByRole('button', { name: 'Eliminar' })).not.toBeInTheDocument()
    expect(row.getByRole('link', { name: 'Se cambia en Deudas' })).toHaveAttribute('href', expect.stringContaining('/deudas/9'))
    expect(row.getAllByRole('option').map((o) => o.textContent)).toEqual(['Pendiente', 'Pagado'])
  })

  it('says why a payment was refused', async () => {
    vi.mocked(api.saveFixed).mockRejectedValue(new Error('primero paga la cuota de Noviembre 2026'))
    const row = show()
    await userEvent.selectOptions(row.getByLabelText('Estado'), 'Pagado')
    expect(await screen.findByRole('alert')).toHaveTextContent('primero paga la cuota de Noviembre 2026')
    expect(onChange).not.toHaveBeenCalled()
  })
})
