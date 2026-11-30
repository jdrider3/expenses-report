import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { moneyValue } from '../test/format'
import { monthDetail } from '../test/fixtures'
import MonthsPage from './MonthsPage'

vi.mock('../api', () => ({ api: { listMonths: vi.fn(), createMonth: vi.fn(), deleteMonth: vi.fn(), getFundSettings: vi.fn() } }))

const MONTHS = [{ id: 2, year: 2026, month: 12 }, { id: 1, year: 2026, month: 11 }]

const setup = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<MonthsPage />} />
        <Route path="/meses/:id" element={<p>página del mes</p>} />
      </Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.listMonths).mockResolvedValue(MONTHS)
  vi.mocked(api.deleteMonth).mockResolvedValue(undefined)
  vi.mocked(api.getFundSettings).mockResolvedValue({ frequency: 'Quincenal', aporte1: 0, aporte2: 0 })
})

describe('MonthsPage', () => {
  it('lists months as links to their pages', async () => {
    setup()
    expect(await screen.findByRole('link', { name: 'Diciembre 2026' })).toHaveAttribute('href', '/meses/2')
    expect(screen.getByRole('link', { name: 'Noviembre 2026' })).toHaveAttribute('href', '/meses/1')
  })

  it('shows an empty state when there are no months', async () => {
    vi.mocked(api.listMonths).mockResolvedValue([])
    setup()
    expect(await screen.findByText('Aún no hay meses. Crea el primero arriba.')).toBeInTheDocument()
  })

  it('shows the list error', async () => {
    vi.mocked(api.listMonths).mockRejectedValue(new Error('sin conexión'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('Error: sin conexión')
  })

  describe('create month', () => {
    const fill = () => {
      fireEvent.change(screen.getByLabelText('Año'), { target: { value: '2027' } })
      fireEvent.change(screen.getByLabelText('Mes'), { target: { value: '3' } })
      fireEvent.change(screen.getByLabelText('Aporte quincena 1'), { target: { value: '1650000' } })
      fireEvent.change(screen.getByLabelText('Aporte quincena 2'), { target: { value: '1500000' } })
    }

    it('copies previous amounts by default and opens the new month', async () => {
      vi.mocked(api.createMonth).mockResolvedValue(monthDetail({ month: { id: 9, year: 2027, month: 3 } }))
      setup()
      await screen.findByRole('link', { name: 'Diciembre 2026' })
      fill()
      await userEvent.click(screen.getByRole('button', { name: 'Crear' }))

      expect(api.createMonth).toHaveBeenCalledWith(2027, 3, true, { frequency: 'Quincenal', aporte1: 1_650_000, aporte2: 1_500_000 })
      expect(await screen.findByText('página del mes')).toBeInTheDocument()
    })

    it('uses the plantilla amounts when "copiar" is unchecked', async () => {
      vi.mocked(api.createMonth).mockResolvedValue(monthDetail())
      setup()
      await screen.findByRole('link', { name: 'Diciembre 2026' })
      fill()
      await userEvent.click(screen.getByRole('checkbox', { name: /Copiar montos del mes anterior/ }))
      await userEvent.click(screen.getByRole('button', { name: 'Crear' }))
      expect(api.createMonth).toHaveBeenCalledWith(2027, 3, false, { frequency: 'Quincenal', aporte1: 1_650_000, aporte2: 1_500_000 })
    })

    it('prefills the budget from the plantilla', async () => {
      vi.mocked(api.getFundSettings).mockResolvedValue({ frequency: 'Quincenal', aporte1: 1_650_000, aporte2: 1_500_000 })
      setup()
      await waitFor(() => expect(screen.getByLabelText('Aporte quincena 1')).toHaveValue(moneyValue(1_650_000)))
      expect(screen.getByLabelText('Aporte quincena 2')).toHaveValue(moneyValue(1_500_000))
    })

    it('creates a Mensual month with a single aporte when the plantilla is Mensual', async () => {
      vi.mocked(api.getFundSettings).mockResolvedValue({ frequency: 'Mensual', aporte1: 3_000_000, aporte2: 0 })
      vi.mocked(api.createMonth).mockResolvedValue(monthDetail())
      setup()
      await waitFor(() => expect(screen.getByLabelText('Aporte mensual')).toHaveValue(moneyValue(3_000_000)))
      expect(screen.queryByLabelText('Aporte quincena 2')).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Crear' }))
      expect(api.createMonth).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), true, { frequency: 'Mensual', aporte1: 3_000_000, aporte2: 0 })
    })

    it('lets the user override the plantilla frequency for this month', async () => {
      setup()
      await userEvent.selectOptions(await screen.findByLabelText('Frecuencia'), 'Mensual')
      expect(screen.getByLabelText('Aporte mensual')).toBeInTheDocument()
    })

    it('shows the error and stays on the page when creation fails', async () => {
      vi.mocked(api.createMonth).mockRejectedValue(new Error('el mes ya existe'))
      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Crear' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Error: el mes ya existe')
      expect(screen.queryByText('página del mes')).not.toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Crear' })).toBeEnabled())
    })

    it('disables Crear while the request is in flight', async () => {
      let finish!: (d: ReturnType<typeof monthDetail>) => void
      vi.mocked(api.createMonth).mockReturnValue(new Promise((r) => { finish = r }))
      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Crear' }))
      expect(screen.getByRole('button', { name: 'Crear' })).toBeDisabled()
      finish(monthDetail())
      expect(await screen.findByText('página del mes')).toBeInTheDocument()
    })
  })

  describe('delete month', () => {
    const clickDelete = async () => {
      await screen.findByRole('link', { name: 'Diciembre 2026' })
      await userEvent.click(screen.getAllByRole('button', { name: 'Eliminar' })[0])
    }

    it('asks for confirmation in a dialog and deletes on Eliminar', async () => {
      setup()
      await clickDelete()
      const dialog = screen.getByRole('dialog', { name: 'Confirmar eliminación' })
      expect(dialog).toHaveTextContent('¿Eliminar Diciembre 2026 y todos sus datos?')

      await userEvent.click(within(dialog).getByRole('button', { name: 'Eliminar' }))
      await waitFor(() => expect(api.deleteMonth).toHaveBeenCalledWith(2))
      await waitFor(() => expect(api.listMonths).toHaveBeenCalledTimes(2))
    })

    it('does nothing when the dialog is cancelled', async () => {
      setup()
      await clickDelete()
      await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
      expect(api.deleteMonth).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})
