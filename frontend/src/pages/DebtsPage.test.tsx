import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { debt, debtDetail } from '../test/fixtures'
import { money } from '../test/format'
import DebtsPage from './DebtsPage'

vi.mock('../api', () => ({ api: { listDebts: vi.fn(), createDebt: vi.fn() } }))

const LIST = {
  debts: [debt(), debt({ id: 2, name: 'Nevera', entity: '', balance: 0, paid: true })],
  totalBalance: 900_000, totalOriginal: 1_200_000, totalMonthly: 100_000,
}

const setup = () => render(<MemoryRouter><DebtsPage /></MemoryRouter>)

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.listDebts).mockResolvedValue(LIST)
  vi.mocked(api.createDebt).mockResolvedValue(debtDetail())
})

const fill = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Agregar deuda' }))
  await userEvent.type(screen.getByLabelText('Nombre'), 'Moto')
  fireEvent.change(screen.getByLabelText('Monto original'), { target: { value: '5000000' } })
  fireEvent.change(screen.getByLabelText('Saldo actual'), { target: { value: '4000000' } })
  fireEvent.change(screen.getByLabelText('Valor de la cuota'), { target: { value: '300000' } })
}

describe('DebtsPage', () => {
  it('shows the totals, each debt with its progress, and the paid ones apart', async () => {
    setup()
    expect(await screen.findByRole('link', { name: 'Carro' })).toHaveAttribute('href', '/deudas/1')
    expect(screen.getByText('Deuda total').nextSibling).toHaveTextContent(money(900_000))
    expect(screen.getByText('Pago mensual total').nextSibling).toHaveTextContent(money(100_000))
    // The header keeps only the two totals: no original amount and no overall progress.
    expect(screen.queryByText('Monto original')).not.toBeInTheDocument()
    expect(screen.queryByRole('progressbar', { name: 'Avance total' })).not.toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Avance de Nevera' })).toHaveAttribute('aria-valuenow', '100')
    expect(screen.getByText(/4 de 12/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Pagadas' })).toBeInTheDocument()
  })

  it('groups the debts in a panel per entity, the paid ones apart', async () => {
    vi.mocked(api.listDebts).mockResolvedValue({
      ...LIST,
      debts: [
        debt({ id: 1, name: 'Carro', entity: 'Davivienda' }),
        debt({ id: 2, name: 'Tarjeta', entity: 'Bancolombia' }),
        debt({ id: 3, name: 'Casa', entity: 'davivienda' }),
        debt({ id: 4, name: 'Libre inversión', entity: 'Davivienda', balance: 0, paid: true }),
      ],
    })
    setup()
    await screen.findByRole('link', { name: 'Carro' })
    const panels = screen.getAllByRole('region').filter((r) => r.getAttribute('aria-label') !== 'Totales')
    expect(panels.map((p) => p.getAttribute('aria-label'))).toEqual(['Bancolombia', 'Davivienda', 'Davivienda'])
    expect(within(panels[1]).getAllByRole('link').map((l) => l.textContent)).toEqual(['Carro', 'Casa'])
    expect(within(panels[1]).getByText('2 deudas')).toBeInTheDocument()
    expect(within(panels[2]).getByRole('link', { name: 'Libre inversión' })).toBeInTheDocument()
  })

  it('shows an empty state', async () => {
    vi.mocked(api.listDebts).mockResolvedValue({ debts: [], totalBalance: 0, totalOriginal: 0, totalMonthly: 0 })
    setup()
    expect(await screen.findByText('Aún no tienes deudas registradas.')).toBeInTheDocument()
  })

  it('shows the loading error', async () => {
    vi.mocked(api.listDebts).mockRejectedValue(new Error('sin conexión'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('sin conexión')
  })

  it('adds a debt, reading a rate with a decimal comma', async () => {
    setup()
    await screen.findByRole('link', { name: 'Carro' })
    await fill()
    await userEvent.type(screen.getByLabelText('Tasa de interés (%)'), '18,5')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(api.createDebt).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Moto', originalAmount: 5_000_000, balance: 4_000_000, payment: 300_000, rate: 18.5, rateType: 'EA',
    }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.listDebts).toHaveBeenCalledTimes(2)
  })

  it('rejects an unreadable rate and shows what the server answers', async () => {
    vi.mocked(api.createDebt).mockRejectedValue(new Error('la cuota no cubre los intereses'))
    setup()
    await screen.findByRole('link', { name: 'Carro' })
    await fill()
    await userEvent.type(screen.getByLabelText('Tasa de interés (%)'), 'abc')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe la tasa')
    expect(api.createDebt).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Tasa de interés (%)'), { target: { value: '2' } })
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(await screen.findByText('la cuota no cubre los intereses')).toBeInTheDocument()
  })
})
