import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type VariableExpense } from '../api'
import { summary, variable } from '../test/fixtures'
import { money as formatCOP, signed } from '../test/format'
import { today } from '../util'
import OtherExpensesTable from './OtherExpensesTable'

vi.mock('../api', () => ({ api: { saveVariable: vi.fn(), deleteVariable: vi.fn() } }))

const onChange = vi.fn()
const ROWS = [variable(), variable({ id: 2, concept: 'Gasolina', category: 'Transporte', amount: 150_000, date: '2026-12-07' })]
const setup = (rows: VariableExpense[] = ROWS, s = summary(), year = 2026, month = 12) =>
  render(<OtherExpensesTable monthId={1} year={year} month={month} rows={rows} summary={s} onChange={onChange} />)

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
    expect(screen.getByRole('region', { name: 'Gastos del día a día' })).toHaveTextContent(`Disponible ${formatCOP(2_800_000)}`)
  })

  it('shows the running available balance after each expense, in date order', () => {
    setup()
    expect(screen.getByText('Mercado').closest('tr')).toHaveTextContent(formatCOP(3_050_000))
    expect(screen.getByText('Gasolina').closest('tr')).toHaveTextContent(formatCOP(2_900_000))
  })

  it('colors the available figure green while more than half of the budget is left', () => {
    setup()
    expect(screen.getByText('Disponible', { selector: 'td' }).nextElementSibling).toHaveClass('text-ok')
    expect(screen.queryByText('Excedido')).not.toBeInTheDocument()
  })

  it('turns amber below 50% and red below 10%, with a warning', () => {
    const { unmount } = setup(ROWS, summary({ presupuestoFondo: 1000, gastadoFondo: 600, disponibleFondo: 400 }))
    expect(screen.getByText('Disponible', { selector: 'td' }).nextElementSibling).toHaveClass('text-warn')
    expect(screen.getByText('Queda menos de la mitad')).toBeInTheDocument()
    unmount()
    setup(ROWS, summary({ presupuestoFondo: 1000, gastadoFondo: 950, disponibleFondo: 50 }))
    expect(screen.getByText('Disponible', { selector: 'td' }).nextElementSibling).toHaveClass('text-neg')
    expect(screen.getByText('Queda menos del 10%')).toBeInTheDocument()
  })

  it('marks the fund as Excedido when expenses exceed the budget', () => {
    setup(ROWS, summary({ presupuestoFondo: 100_000, gastadoFondo: 400_000, disponibleFondo: -300_000 }))
    // Told by the minus sign of the amount, not by a colour.
    expect(screen.getByText('Excedido')).not.toHaveClass('text-neg')
    expect(screen.getByRole('region', { name: 'Gastos del día a día' })).toHaveTextContent(`Disponible ${signed(-300_000)} · Excedido`)
    expect(screen.getByText('Gasolina').closest('tr')).toHaveTextContent(signed(-300_000))
    const available = screen.getByText('Disponible', { selector: 'td' }).nextElementSibling
    expect(available).toHaveTextContent(signed(-300_000))
    expect(available).not.toHaveClass('text-neg')
  })

  it('warns about a high spending pace when the fund is used faster than the month passes', () => {
    setup(ROWS, summary({ presupuestoFondo: 1000, gastadoFondo: 600, disponibleFondo: 400 }), 2099, 1)
    expect(screen.getByText(/Ritmo de gasto alto: 60% del presupuesto gastado, 0% del mes transcurrido/)).toBeInTheDocument()
  })

  it('shows no pace warning for a past month or without a budget', () => {
    const { unmount } = setup(ROWS, summary({ presupuestoFondo: 1000, gastadoFondo: 600, disponibleFondo: 400 }), 2000, 1)
    expect(screen.queryByText(/Ritmo de gasto alto/)).not.toBeInTheDocument()
    unmount()
    setup([], summary({ presupuestoFondo: 0, gastadoFondo: 0, disponibleFondo: 0 }), 2099, 1)
    expect(screen.queryByText(/Ritmo de gasto alto/)).not.toBeInTheDocument()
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

    describe('going over the budget', () => {
      const OVER = summary({ presupuestoFondo: 100_000, gastadoFondo: 400_000, disponibleFondo: -300_000, saldoMes: 1_000_000, ahorroFijo: 500_000 })
      const addExpense = async (s = OVER) => {
        setup(ROWS, s)
        await userEvent.click(screen.getByRole('button', { name: 'Agregar gasto' }))
        const dlg = within(screen.getByRole('dialog', { name: 'Nuevo gasto' }))
        fireEvent.change(dlg.getByLabelText('Concepto'), { target: { value: 'Cine' } })
        fireEvent.change(dlg.getByLabelText('Monto'), { target: { value: '60000' } })
        await userEvent.click(dlg.getByRole('button', { name: 'Guardar' }))
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      }

      it('says the money now comes out of the savings once an expense leaves the budget overspent', async () => {
        await addExpense()
        const notice = screen.getByRole('alert')
        expect(notice).toHaveTextContent(`Superaste el presupuesto de Gastos del día a día por ${formatCOP(300_000)}`)
        expect(notice).toHaveTextContent('Ese dinero sale de tu saldo')
      })

      it('says the fixed Ahorro went down once the saldo is used up', async () => {
        await addExpense(summary({ ...OVER, saldoMes: 0, ahorroFijo: 300_000, ahorroPlaneado: 500_000, ahorroPosible: 300_000 }))
        expect(screen.getByRole('alert')).toHaveTextContent(
          `Ya no queda saldo disponible, así que el ahorro fijo bajó a ${formatCOP(300_000)} de los ${formatCOP(500_000)} que apartaste.`,
        )
      })

      it('says what spending more will do when the saldo is exactly used up', async () => {
        await addExpense(summary({ ...OVER, saldoMes: 0, ahorroFijo: 500_000, ahorroPlaneado: 500_000 }))
        expect(screen.getByRole('alert')).toHaveTextContent('lo que gastes desde ahora baja el ahorro fijo')
      })

      it('says the month is negative once there is no fixed Ahorro left either', async () => {
        await addExpense(summary({ ...OVER, saldoMes: -200_000, ahorroFijo: 0, ahorroPlaneado: 500_000, ahorroPosible: 0 }))
        expect(screen.getByRole('alert')).toHaveTextContent('Ya no queda saldo ni ahorro fijo: el mes quedó en negativo.')
      })

      it('stays quiet before anything is added, even when the budget is already overspent', () => {
        setup(ROWS, OVER)
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      })

      it('does not warn when the new expense still fits the budget', async () => {
        await addExpense(summary())
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      })

      it('goes away with Entendido', async () => {
        await addExpense()
        await userEvent.click(screen.getByRole('button', { name: 'Entendido' }))
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      })
    })

    it('closes without saving on Cancelar', async () => {
      const dlg = await open()
      await userEvent.click(dlg.getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(api.saveVariable).not.toHaveBeenCalled()
    })
  })
})
