import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { fixed, income, monthDetail, summary } from '../test/fixtures'
import { money } from '../test/format'
import { CloseMonthDialog } from './CloseMonthDialog'

vi.mock('../api', () => ({ api: { closeMonth: vi.fn() } }))

const onClosed = vi.fn()
const onCancel = vi.fn()

// A month with nothing left to settle: every fixed expense is paid.
const settled = (over: Parameters<typeof monthDetail>[0] = {}) =>
  monthDetail({ fixed: [fixed({ status: 'Pagado' })], incomes: [income({ status: 'Recibido' })], ...over })

const setup = (d = settled()) => {
  render(<CloseMonthDialog month={d} onClosed={onClosed} onCancel={onCancel} />)
  return within(screen.getByRole('dialog', { name: 'Cerrar mes' }))
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('CloseMonthDialog', () => {
  it('previews the month numbers from the backend summary', () => {
    const dlg = setup(settled({ summary: summary({ saldoMes: 3_900_000 }) }))
    expect(dlg.getByText('Saldo final').closest('div')).toHaveTextContent(money(3_900_000))
    expect(dlg.getByText('Ingresos esperados').closest('div')).toHaveTextContent(money(16_200_000))
  })

  describe('pending fixed expenses', () => {
    const blocked = () => setup(monthDetail({ fixed: [fixed({ concept: 'Arriendo' }), fixed({ id: 2, concept: 'Internet', status: 'Pagado' })] }))

    it('block closing and name the pending ones', () => {
      const dlg = blocked()
      const alert = dlg.getByRole('alert')
      expect(alert).toHaveTextContent('hay gastos fijos pendientes')
      expect(alert).toHaveTextContent('Arriendo')
      expect(alert).not.toHaveTextContent('Internet')
      expect(dlg.getByRole('button', { name: 'Cerrar mes' })).toBeDisabled()
    })

    it('disable the destination choice and never call the API', async () => {
      const dlg = blocked()
      expect(dlg.getByRole('radio', { name: /Al saldo del mes siguiente/ })).toBeDisabled()
      await userEvent.click(dlg.getByRole('button', { name: 'Cerrar mes' }))
      expect(api.closeMonth).not.toHaveBeenCalled()
    })
  })

  it('does not block on N/A fixed expenses and shows no blocking alert', () => {
    const dlg = setup(settled({ fixed: [fixed({ status: 'N/A' }), fixed({ id: 2, status: 'Pagado' })] }))
    expect(dlg.queryByRole('alert')).not.toBeInTheDocument()
    expect(dlg.getByRole('button', { name: 'Cerrar mes' })).toBeEnabled()
  })

  it('only warns about pending incomes', () => {
    const dlg = setup(settled({ incomes: [income({ source: 'Bono', status: 'Pendiente' })] }))
    expect(dlg.getByText(/Ingresos pendientes \(no impiden cerrar\): Bono/)).toBeInTheDocument()
    expect(dlg.getByRole('button', { name: 'Cerrar mes' })).toBeEnabled()
  })

  describe('destination', () => {
    it('defaults to the next month', () => {
      const dlg = setup()
      expect(dlg.getByRole('radio', { name: /Al saldo del mes siguiente/ })).toBeChecked()
      expect(dlg.getByRole('radio', { name: /A Ahorro/ })).not.toBeChecked()
    })

    it('says how much goes to Ahorro when the saldo is positive', () => {
      const dlg = setup(settled({ summary: summary({ saldoMes: 1_200_000 }) }))
      expect(dlg.getByRole('radio', { name: /A Ahorro/ })).toBeEnabled()
      expect(dlg.getByText(`Se suman ${money(1_200_000)} al ahorro de este mes.`)).toBeInTheDocument()
    })

    it.each([0, -50_000])('disables Ahorro when the saldo is %i', (saldo) => {
      const dlg = setup(settled({ summary: summary({ saldoMes: saldo }) }))
      expect(dlg.getByRole('radio', { name: /A Ahorro/ })).toBeDisabled()
      expect(dlg.getByText('Solo disponible cuando el saldo es positivo.')).toBeInTheDocument()
      expect(dlg.getByRole('radio', { name: /Al saldo del mes siguiente/ })).toBeChecked()
    })
  })

  describe('closing', () => {
    it('closes to the next month by default and hands the updated month back', async () => {
      const closed = monthDetail({ month: { id: 1, year: 2026, month: 12, savingsBase: 0, closedAt: '2026-12-31 10:00:00' } })
      vi.mocked(api.closeMonth).mockResolvedValue(closed)
      const dlg = setup()
      await userEvent.click(dlg.getByRole('button', { name: 'Cerrar mes' }))
      expect(api.closeMonth).toHaveBeenCalledWith(1, 'Siguiente')
      await waitFor(() => expect(onClosed).toHaveBeenCalledWith(closed))
    })

    it('closes to Ahorro when chosen', async () => {
      vi.mocked(api.closeMonth).mockResolvedValue(monthDetail())
      const dlg = setup()
      await userEvent.click(dlg.getByRole('radio', { name: /A Ahorro/ }))
      await userEvent.click(dlg.getByRole('button', { name: 'Cerrar mes' }))
      expect(api.closeMonth).toHaveBeenCalledWith(1, 'Ahorro')
    })

    it('shows the server error and stays open', async () => {
      vi.mocked(api.closeMonth).mockRejectedValue(new Error('el mes siguiente ya está cerrado'))
      const dlg = setup()
      await userEvent.click(dlg.getByRole('button', { name: 'Cerrar mes' }))
      expect(await dlg.findByRole('alert')).toHaveTextContent('el mes siguiente ya está cerrado')
      expect(onClosed).not.toHaveBeenCalled()
      await waitFor(() => expect(dlg.getByRole('button', { name: 'Cerrar mes' })).toBeEnabled())
    })

    it('disables the button while the request is in flight', async () => {
      let finish!: (d: ReturnType<typeof monthDetail>) => void
      vi.mocked(api.closeMonth).mockReturnValue(new Promise((r) => { finish = r }))
      const dlg = setup()
      await userEvent.click(dlg.getByRole('button', { name: 'Cerrar mes' }))
      expect(dlg.getByRole('button', { name: 'Cerrar mes' })).toBeDisabled()
      expect(dlg.getByRole('button', { name: 'Cancelar' })).toBeDisabled()
      finish(monthDetail())
      await waitFor(() => expect(onClosed).toHaveBeenCalled())
    })

    it('cancels without calling the API', async () => {
      const dlg = setup()
      await userEvent.click(dlg.getByRole('button', { name: 'Cancelar' }))
      expect(onCancel).toHaveBeenCalled()
      expect(api.closeMonth).not.toHaveBeenCalled()
    })

    it('cancels on Escape', () => {
      setup()
      screen.getByRole('dialog', { name: 'Cerrar mes' }).dispatchEvent(new Event('cancel', { cancelable: true }))
      expect(onCancel).toHaveBeenCalled()
    })
  })
})
