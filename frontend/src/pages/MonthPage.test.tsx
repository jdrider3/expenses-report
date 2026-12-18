import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { fixed, income, monthDetail, summary } from '../test/fixtures'
import { money } from '../test/format'
import MonthPage from './MonthPage'
import { stubScreen } from '../test/screen'
import { act } from '@testing-library/react'

vi.mock('../api', () => ({ api: { getMonth: vi.fn(), closeMonth: vi.fn(), reopenMonth: vi.fn(), setSavings: vi.fn() } }))

const setup = () =>
  render(
    <MemoryRouter initialEntries={['/meses/1']}>
      <Routes>
        <Route path="/meses/:id" element={<MonthPage />} />
        <Route path="/" element={<p>home</p>} />
      </Routes>
    </MemoryRouter>,
  )

// Amounts that are not meant to be changed casually sit behind a padlock that asks first.
const unlock = async (what: string) => {
  await userEvent.click(await screen.findByRole('button', { name: `Desbloquear ${what}` }))
  await userEvent.click(screen.getByRole('button', { name: 'Desbloquear' }))
}

beforeEach(() => vi.clearAllMocks())

describe('MonthPage', () => {
  it('shows a loading state, then the month', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { level: 1, name: 'Diciembre 2026' })).toBeInTheDocument()
    expect(api.getMonth).toHaveBeenCalledWith(1)
  })

  it('shows the fixed Ahorro and the progress toward the goal in the savings panel', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail({ summary: summary({ ahorroFijo: 800_000, metaAhorro: 6_000_000, porcentajeMeta: 40 }) }))
    setup()
    const panel = await screen.findByRole('region', { name: 'Meta de ahorro' })
    expect(within(panel).getByText('Ahorro fijo').nextElementSibling).toHaveTextContent(money(800_000))
    expect(within(panel).getByRole('button', { name: 'Desbloquear ahorro fijo' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Resumen del mes' })).queryByText('Ahorro fijo')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Meta de ahorro' })).toHaveTextContent('40% de la meta')
  })

  it('changes the fixed Ahorro of an open month and shows the new saldo', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    vi.mocked(api.setSavings).mockResolvedValue(monthDetail({ summary: summary({ ahorroFijo: 900_000, saldoMes: 1_234_567 }) }))
    setup()
    await unlock('ahorro fijo')
    const input = screen.getByLabelText('ahorro fijo')
    await userEvent.clear(input)
    await userEvent.type(input, '900000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(api.setSavings).toHaveBeenCalledWith(1, { savingsBase: 900_000 })
    expect(await within(screen.getByRole('region', { name: 'Resumen del mes' })).findByText(money(1_234_567))).toBeInTheDocument()
  })

  it('shows why the fixed Ahorro could not be changed', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    vi.mocked(api.setSavings).mockRejectedValue(new Error('el mes está cerrado'))
    setup()
    await unlock('ahorro fijo')
    await userEvent.type(screen.getByLabelText('ahorro fijo'), '1')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('el mes está cerrado')
  })

  it("changes the month's savings goal only, and shows the new percent", async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    vi.mocked(api.setSavings).mockResolvedValue(monthDetail({ summary: summary({ metaAhorro: 9_000_000, porcentajeMeta: 49 }) }))
    setup()
    await unlock('meta de ahorro')
    const input = screen.getByLabelText('meta de ahorro')
    await userEvent.clear(input)
    await userEvent.type(input, '9000000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(api.setSavings).toHaveBeenCalledWith(1, { savingsGoal: 9_000_000 })
    expect(await screen.findByText('49% de la meta')).toBeInTheDocument()
  })

  it('shows why the goal could not be changed', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    vi.mocked(api.setSavings).mockRejectedValue(new Error('el mes está cerrado'))
    setup()
    await unlock('meta de ahorro')
    await userEvent.type(screen.getByLabelText('meta de ahorro'), '1')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('el mes está cerrado')
  })

  it('does not offer to change the goal of a closed month', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail({ month: { id: 1, year: 2026, month: 12, savingsBase: 0, closedAt: '2026-12-31 10:00:00' } }))
    setup()
    await screen.findByRole('region', { name: 'Meta de ahorro' })
    expect(screen.queryByLabelText('meta de ahorro')).not.toBeInTheDocument()
  })

  it('does not offer to change the fixed Ahorro of a closed month', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail({ month: { id: 1, year: 2026, month: 12, savingsBase: 0, closedAt: '2026-12-31 10:00:00' } }))
    setup()
    await screen.findByRole('region', { name: 'Resumen del mes' })
    expect(screen.queryByLabelText('ahorro fijo')).not.toBeInTheDocument()
  })

  it('renders the summary banner and the five sections', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByRole('region', { name: 'Resumen del mes' })).toBeInTheDocument()
    for (const name of ['Gastos fijos y personales', 'Ingresos', 'Presupuesto para Gastos del día a día', 'Gastos del día a día']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument()
    }
  })

  it('passes the month data down to the tables', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    expect(await screen.findByText('Arriendo')).toBeInTheDocument()
    expect(screen.getByText('Salario 1')).toBeInTheDocument()
    expect(screen.getByText('Mercado')).toBeInTheDocument()
    expect(screen.getByText('Presupuesto quincena 2')).toBeInTheDocument()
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

    // The banner now shows the fixed Ahorro that comes off the Saldo; the closing Ahorro is part of the report.
    it('shows the closing Ahorro (fixed amount plus what the close added) in the closing report', async () => {
      vi.mocked(api.getMonth).mockResolvedValue(closedMonth())
      setup()
      const report = await screen.findByRole('region', { name: 'Reporte de cierre' })
      expect(within(report).getByText('Ahorro al cierre').nextElementSibling).toHaveTextContent(money(4_400_000))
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

describe('MonthPage when the screen changes width', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps an open add sheet and what was typed, then follows once it is closed', async () => {
    const device = stubScreen(true)
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    await userEvent.click(await screen.findByRole('tab', { name: 'Ingresos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Agregar ingreso' }))
    await userEvent.type(screen.getByLabelText('Fuente'), 'Venta')

    act(() => device.set(false))
    expect(screen.getByLabelText('Fuente')).toHaveValue('Venta')

    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    act(() => device.set(true))
    expect(screen.getByRole('tab', { name: 'Ingresos' })).toHaveAttribute('aria-selected', 'true')
  })
})
