import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { fixed, income, monthDetail } from '../test/fixtures'
import { money } from '../test/format'
import MonthPage from './MonthPage'

vi.mock('../api', () => ({ api: { getMonth: vi.fn(), closeMonth: vi.fn(), reopenMonth: vi.fn() } }))

const setup = () =>
  render(
    <MemoryRouter initialEntries={['/meses/1']}>
      <Routes>
        <Route path="/meses/:id" element={<MonthPage />} />
        <Route path="/" element={<p>home</p>} />
      </Routes>
    </MemoryRouter>,
  )

beforeEach(() => vi.clearAllMocks())

describe('MonthPage', () => {
  it('shows a loading state, then the month', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Diciembre 2026' })).toBeInTheDocument()
    expect(api.getMonth).toHaveBeenCalledWith(1)
  })

  it("shows the month's Ahorro and the goal in the summary banner", async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail({ month: { id: 1, year: 2026, month: 12, savingsBase: 800_000 }, savingsGoal: 6_000_000 }))
    setup()
    const banner = await screen.findByRole('region', { name: 'Resumen del mes' })
    expect(banner).toHaveTextContent(`Ahorro${money(800_000)}meta ${money(6_000_000)}`)
  })

  it('renders the summary banner and the five sections', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByRole('region', { name: 'Resumen del mes' })).toBeInTheDocument()
    for (const name of ['Gastos fijos y personales', 'Ingresos', 'Presupuesto para Otros gastos', 'Otros gastos']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument()
    }
  })

  it('passes the month data down to the tables', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    expect(await screen.findByText('Arriendo')).toBeInTheDocument()
    expect(screen.getByText('Salario 1')).toBeInTheDocument()
    expect(screen.getByText('Mercado')).toBeInTheDocument()
    expect(screen.getByText('Aporte Quincena 2')).toBeInTheDocument()
  })

  it('links back to the months list', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    expect(await screen.findByRole('link', { name: '← Meses' })).toHaveAttribute('href', '/')
  })

  describe('closing the month', () => {
    const CLOSED_AT = '2026-12-31 10:00:00'
    const report = {
      summary: monthDetail().summary, destination: 'Ahorro' as const,
      ahorroBase: 500_000, ahorroCierre: 4_400_000, ahorroMeta: 5_000_000, pendingIncomes: [],
    }
    const closedMonth = (over = {}) =>
      monthDetail({
        month: { id: 1, year: 2026, month: 12, savingsBase: 500_000, closedAt: CLOSED_AT },
        fixed: [fixed({ status: 'Pagado' })], incomes: [income({ status: 'Recibido' })], report, ...over,
      })

    it('offers Cerrar mes on an open month and opens the dialog', async () => {
      vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Cerrar mes' }))
      expect(screen.getByRole('dialog', { name: 'Cerrar mes' })).toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Reporte de cierre' })).not.toBeInTheDocument()
    })

    it('dismisses the dialog on Cancelar', async () => {
      vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Cerrar mes' }))
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('shows the closed month with its report after confirming, without reloading', async () => {
      vi.mocked(api.getMonth).mockResolvedValue(monthDetail({ fixed: [fixed({ status: 'Pagado' })] }))
      vi.mocked(api.closeMonth).mockResolvedValue(closedMonth())
      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Cerrar mes' }))
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cerrar mes' }))

      expect(await screen.findByRole('status')).toHaveTextContent('Mes cerrado el 2026-12-31')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByRole('region', { name: 'Reporte de cierre' })).toHaveTextContent('El saldo se envió a Ahorro')
      expect(screen.queryByRole('button', { name: 'Cerrar mes' })).not.toBeInTheDocument()
      expect(api.getMonth).toHaveBeenCalledTimes(1)
    })

    it('is read-only: every control of the tables is disabled', async () => {
      vi.mocked(api.getMonth).mockResolvedValue(closedMonth())
      setup()
      await screen.findByRole('status')
      for (const name of [/^Agregar/, 'Eliminar']) {
        const buttons = screen.getAllByRole('button', { name })
        expect(buttons.length).toBeGreaterThan(1)
        for (const b of buttons) expect(b).toBeDisabled()
      }
    })

    it('shows the closing Ahorro (starting amount plus what the close added) in the banner', async () => {
      vi.mocked(api.getMonth).mockResolvedValue(closedMonth())
      setup()
      const banner = await screen.findByRole('region', { name: 'Resumen del mes' })
      expect(banner).toHaveTextContent(/Ahorro\$\s4\.400\.000/)
    })

    it('reopens the month', async () => {
      vi.mocked(api.getMonth).mockResolvedValue(closedMonth())
      vi.mocked(api.reopenMonth).mockResolvedValue(monthDetail())
      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Reabrir mes' }))
      expect(api.reopenMonth).toHaveBeenCalledWith(1)
      expect(await screen.findByRole('button', { name: 'Cerrar mes' })).toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Reporte de cierre' })).not.toBeInTheDocument()
    })

    it('shows why reopening failed and stays closed', async () => {
      vi.mocked(api.getMonth).mockResolvedValue(closedMonth())
      vi.mocked(api.reopenMonth).mockRejectedValue(new Error('el mes siguiente está cerrado'))
      setup()
      await userEvent.click(await screen.findByRole('button', { name: 'Reabrir mes' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Error: el mes siguiente está cerrado')
      expect(screen.getByRole('status')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Reabrir mes' })).toBeEnabled())
    })
  })

  it('shows the error and a way back when loading fails', async () => {
    vi.mocked(api.getMonth).mockRejectedValue(new Error('no encontrado'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('Error: no encontrado')
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/')
  })
})
