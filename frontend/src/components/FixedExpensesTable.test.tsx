import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
    expect(within(rowOf('Arriendo Cota')).getByLabelText('Monto')).toHaveValue(moneyValue(3_573_400))
    expect(within(rowOf('Arriendo Cota')).getByLabelText('Estado')).toHaveValue('Pendiente')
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
    const row = rowOf('Arriendo Cota')
    expect(within(row).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()

    fireEvent.change(within(row).getByLabelText('Monto'), { target: { value: '3600000' } })
    await userEvent.click(within(row).getByRole('button', { name: 'Guardar' }))

    expect(api.saveFixed).toHaveBeenCalledWith(expect.objectContaining({ id: 1, amount: 3_600_000, status: 'Pendiente' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
  })

  it('saves a changed due date', async () => {
    setup()
    const row = rowOf('Arriendo Cota')
    fireEvent.change(within(row).getByLabelText('Fecha'), { target: { value: '2026-12-10' } })
    await userEvent.click(within(row).getByRole('button', { name: 'Guardar' }))
    expect(api.saveFixed).toHaveBeenCalledWith(expect.objectContaining({ id: 1, dueDate: '2026-12-10' }))
  })

  it('saves immediately when the status changes', async () => {
    setup()
    await userEvent.selectOptions(within(rowOf('Arriendo Cota')).getByLabelText('Estado'), 'Pagado')
    expect(api.saveFixed).toHaveBeenCalledWith(expect.objectContaining({ id: 1, status: 'Pagado' }))
    await waitFor(() => expect(onChange).toHaveBeenCalled())
  })

  it('deletes a row', async () => {
    setup()
    await userEvent.click(within(rowOf('Claro Hogar')).getByRole('button', { name: 'Eliminar' }))
    expect(api.deleteFixed).toHaveBeenCalledWith(2)
    await waitFor(() => expect(onChange).toHaveBeenCalled())
  })

  describe('add form', () => {
    const form = () => screen.getByRole('button', { name: 'Agregar gasto' }).closest('form') as HTMLFormElement

    it('defaults the date to the first day of the month', () => {
      setup()
      expect(within(form()).getByLabelText('Fecha')).toHaveValue('2026-12-01')
    })

    it('creates a Pendiente expense and clears the form', async () => {
      setup()
      const f = within(form())
      fireEvent.change(f.getByLabelText('Categoría'), { target: { value: 'Salud' } })
      fireEvent.change(f.getByLabelText('Concepto'), { target: { value: 'Plan Complementario' } })
      fireEvent.change(f.getByLabelText('Monto'), { target: { value: '720000' } })
      await userEvent.click(f.getByRole('button', { name: 'Agregar gasto' }))

      expect(api.saveFixed).toHaveBeenCalledWith({
        monthId: 1, category: 'Salud', concept: 'Plan Complementario', dueDate: '2026-12-01', amount: 720_000, status: 'Pendiente',
      })
      await waitFor(() => expect(f.getByLabelText('Concepto')).toHaveValue(''))
      expect(onChange).toHaveBeenCalled()
    })

    it('requires a concept', async () => {
      setup()
      await userEvent.click(within(form()).getByRole('button', { name: 'Agregar gasto' }))
      expect(api.saveFixed).not.toHaveBeenCalled()
    })

    it('disables the submit button while the request is in flight', async () => {
      let finish!: () => void
      vi.mocked(api.saveFixed).mockReturnValue(new Promise<void>((r) => { finish = r }) as never)
      setup()
      const f = within(form())
      fireEvent.change(f.getByLabelText('Concepto'), { target: { value: 'X' } })
      await userEvent.click(f.getByRole('button', { name: 'Agregar gasto' }))
      expect(f.getByRole('button', { name: 'Agregar gasto' })).toBeDisabled()

      finish()
      await waitFor(() => expect(f.getByRole('button', { name: 'Agregar gasto' })).toBeEnabled())
    })
  })
})
