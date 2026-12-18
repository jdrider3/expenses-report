import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { moneyValue } from '../test/format'
import { monthDetail } from '../test/fixtures'
import { stubScreen } from '../test/screen'
import MonthsPage from './MonthsPage'
import { act } from '@testing-library/react'

vi.mock('../api', () => ({ api: { listMonths: vi.fn(), createMonth: vi.fn(), deleteMonth: vi.fn(), getFundSettings: vi.fn(), getSavingsSettings: vi.fn() } }))

const MONTHS = [{ id: 2, year: 2026, month: 12, savingsBase: 0 }, { id: 1, year: 2026, month: 11, savingsBase: 0 }]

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
  vi.mocked(api.getSavingsSettings).mockResolvedValue({ defaultBase: 0, goal: 0 })
})

describe('MonthsPage', () => {
  it('lists months as links to their pages', async () => {
    setup()
    expect(await screen.findByRole('link', { name: 'Diciembre 2026' })).toHaveAttribute('href', '/meses/2')
    expect(screen.getByRole('link', { name: 'Noviembre 2026' })).toHaveAttribute('href', '/meses/1')
  })

  it('marks closed months', async () => {
    vi.mocked(api.listMonths).mockResolvedValue([{ ...MONTHS[0], closedAt: '2026-12-31 10:00:00' }, MONTHS[1]])
    setup()
    const closed = (await screen.findByRole('link', { name: 'Diciembre 2026' })).closest('li') as HTMLElement
    expect(within(closed).getByText('Cerrado')).toBeInTheDocument()
    expect(within(screen.getByRole('link', { name: 'Noviembre 2026' }).closest('li') as HTMLElement).queryByText('Cerrado')).not.toBeInTheDocument()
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
      fireEvent.change(screen.getByLabelText('Presupuesto quincena 1'), { target: { value: '1650000' } })
      fireEvent.change(screen.getByLabelText('Presupuesto quincena 2'), { target: { value: '1500000' } })
    }

    it('copies previous amounts by default and opens the new month', async () => {
      vi.mocked(api.createMonth).mockResolvedValue(monthDetail({ month: { id: 9, year: 2027, month: 3, savingsBase: 0 } }))
      setup()
      await screen.findByRole('link', { name: 'Diciembre 2026' })
      fill()
      await userEvent.click(screen.getByRole('button', { name: 'Crear' }))

      expect(api.createMonth).toHaveBeenCalledWith(2027, 3, true, { frequency: 'Quincenal', aporte1: 1_650_000, aporte2: 1_500_000 }, 0)
      expect(await screen.findByText('página del mes')).toBeInTheDocument()
    })

    it('uses the plantilla amounts when "copiar" is unchecked', async () => {
      vi.mocked(api.createMonth).mockResolvedValue(monthDetail())
      setup()
      await screen.findByRole('link', { name: 'Diciembre 2026' })
      fill()
      await userEvent.click(screen.getByRole('checkbox', { name: /Copiar montos del mes anterior/ }))
      await userEvent.click(screen.getByRole('button', { name: 'Crear' }))
      expect(api.createMonth).toHaveBeenCalledWith(2027, 3, false, { frequency: 'Quincenal', aporte1: 1_650_000, aporte2: 1_500_000 }, 0)
    })

    it('prefills the budget from the plantilla', async () => {
      vi.mocked(api.getFundSettings).mockResolvedValue({ frequency: 'Quincenal', aporte1: 1_650_000, aporte2: 1_500_000 })
      setup()
      await waitFor(() => expect(screen.getByLabelText('Presupuesto quincena 1')).toHaveValue(moneyValue(1_650_000)))
      expect(screen.getByLabelText('Presupuesto quincena 2')).toHaveValue(moneyValue(1_500_000))
    })

    it('creates a Mensual month with a single aporte when the plantilla is Mensual', async () => {
      vi.mocked(api.getFundSettings).mockResolvedValue({ frequency: 'Mensual', aporte1: 3_000_000, aporte2: 0 })
      vi.mocked(api.createMonth).mockResolvedValue(monthDetail())
      setup()
      await waitFor(() => expect(screen.getByLabelText('Presupuesto')).toHaveValue(moneyValue(3_000_000)))
      expect(screen.queryByLabelText('Presupuesto quincena 2')).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Crear' }))
      expect(api.createMonth).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), true, { frequency: 'Mensual', aporte1: 3_000_000, aporte2: 0 }, 0)
    })

    it('prefills the fixed Ahorro from the plantilla and sends the edited value', async () => {
      vi.mocked(api.getSavingsSettings).mockResolvedValue({ defaultBase: 500_000, goal: 5_000_000 })
      vi.mocked(api.createMonth).mockResolvedValue(monthDetail())
      setup()
      await waitFor(() => expect(screen.getByLabelText('Ahorro fijo')).toHaveValue(moneyValue(500_000)))
      fireEvent.change(screen.getByLabelText('Ahorro fijo'), { target: { value: '750000' } })
      await userEvent.click(screen.getByRole('button', { name: 'Crear' }))
      expect(api.createMonth).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), true, expect.anything(), 750_000)
    })

    it('keeps what the user typed when the plantilla loads late', async () => {
      let load!: (s: { defaultBase: number; goal: number }) => void
      vi.mocked(api.getSavingsSettings).mockReturnValue(new Promise((r) => { load = r }))
      vi.mocked(api.createMonth).mockResolvedValue(monthDetail())
      setup()
      fireEvent.change(await screen.findByLabelText('Ahorro fijo'), { target: { value: '750000' } })
      load({ defaultBase: 500_000, goal: 0 })
      await waitFor(() => expect(api.getSavingsSettings).toHaveBeenCalled())
      await new Promise((r) => setTimeout(r, 0))
      expect(screen.getByLabelText('Ahorro fijo')).toHaveValue(moneyValue(750_000))
      await userEvent.click(screen.getByRole('button', { name: 'Crear' }))
      expect(api.createMonth).toHaveBeenCalledWith(expect.any(Number), expect.any(Number), true, expect.anything(), 750_000)
    })

    it('shows the error when the savings plantilla cannot be loaded', async () => {
      vi.mocked(api.getSavingsSettings).mockRejectedValue(new Error('sin ahorro'))
      setup()
      expect(await screen.findByRole('alert')).toHaveTextContent('Error: sin ahorro')
    })

    it('lets the user override the plantilla frequency for this month', async () => {
      setup()
      await userEvent.selectOptions(await screen.findByLabelText('Frecuencia'), 'Mensual')
      expect(screen.getByLabelText('Presupuesto')).toBeInTheDocument()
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

describe('MonthsPage on a phone', () => {
  const now = new Date()
  const current = { id: 9, year: now.getFullYear(), month: now.getMonth() + 1, savingsBase: 0 }

  beforeEach(() => { stubScreen(true) })
  afterEach(() => vi.unstubAllGlobals())

  it('keeps the form behind a button once the current month exists', async () => {
    vi.mocked(api.listMonths).mockResolvedValue([current])
    setup()
    const toggle = await screen.findByRole('button', { name: 'Crear otro mes' })
    expect(screen.queryByRole('button', { name: 'Crear' })).not.toBeInTheDocument()
    await userEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Crear' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar el formulario' }))
    expect(screen.queryByRole('button', { name: 'Crear' })).not.toBeInTheDocument()
  })

  it('leaves the form reachable when the list cannot be loaded', async () => {
    vi.mocked(api.listMonths).mockRejectedValue(new Error('sin conexión'))
    setup()
    expect(await screen.findByRole('button', { name: 'Crear' })).toBeInTheDocument()
  })

  it('opens the form while the current month is missing', async () => {
    vi.mocked(api.listMonths).mockResolvedValue([])
    setup()
    expect(await screen.findByRole('button', { name: 'Crear' })).toBeInTheDocument()
  })
})

describe('MonthsPage when the screen narrows', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps a form that is being filled in', async () => {
    const device = stubScreen(false)
    const now = new Date()
    vi.mocked(api.listMonths).mockResolvedValue([{ id: 9, year: now.getFullYear(), month: now.getMonth() + 1, savingsBase: 0 }])
    setup()
    await screen.findByRole('link', { name: /\d{4}/ })
    await userEvent.selectOptions(screen.getByLabelText('Mes'), '1')

    act(() => device.set(true))
    expect(screen.getByLabelText('Mes')).toHaveValue('1')
  })
})
