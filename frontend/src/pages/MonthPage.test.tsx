import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { monthDetail } from '../test/fixtures'
import MonthPage from './MonthPage'

vi.mock('../api', () => ({ api: { getMonth: vi.fn() } }))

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

  it('renders the summary banner and the five sections', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByRole('region', { name: 'Resumen del mes' })).toBeInTheDocument()
    for (const name of ['Gastos fijos y personales', 'Ingresos', 'Aportes quincenales (Fondo común)', 'Otros gastos']) {
      expect(screen.getByRole('region', { name })).toBeInTheDocument()
    }
  })

  it('passes the month data down to the tables', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    expect(await screen.findByText('Arriendo Cota')).toBeInTheDocument()
    expect(screen.getByText('Salario 1 - JD')).toBeInTheDocument()
    expect(screen.getByText('Mercado')).toBeInTheDocument()
    expect(screen.getByText('Aporte Quincena 2')).toBeInTheDocument()
  })

  it('links back to the months list', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
    setup()
    expect(await screen.findByRole('link', { name: '← Meses' })).toHaveAttribute('href', '/')
  })

  it('shows the error and a way back when loading fails', async () => {
    vi.mocked(api.getMonth).mockRejectedValue(new Error('no encontrado'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('Error: no encontrado')
    expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/')
  })
})
