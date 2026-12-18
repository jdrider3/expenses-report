import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { debt, debtDetail } from '../test/fixtures'
import { money } from '../test/format'
import DebtPage from './DebtPage'
import { stubScreen } from '../test/screen'
import { act } from '@testing-library/react'

vi.mock('../api', () => ({ api: { getDebt: vi.fn(), updateDebt: vi.fn(), deleteDebt: vi.fn(), payDebtInstallment: vi.fn(), addDebtAbono: vi.fn(), undoDebtEntry: vi.fn() } }))

const setup = () =>
  render(
    <MemoryRouter initialEntries={['/deudas/1']}>
      <Routes>
        <Route path="/deudas/:id" element={<DebtPage />} />
        <Route path="/deudas" element={<p>lista de deudas</p>} />
      </Routes>
    </MemoryRouter>,
  )

const PAID_ONCE = debtDetail({
  history: [
    { id: 2, kind: 'abono', date: '2027-01-02', number: 0, amount: 50_000, interest: 0, strategy: 'plazo' },
    { id: 1, kind: 'cuota', date: '2027-01-01', number: 3, amount: 100_000, interest: 15_000, strategy: '' },
  ],
  canUndo: true,
})

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.getDebt).mockResolvedValue(debtDetail())
})

describe('DebtPage', () => {
  it('shows the remaining cuotas', async () => {
    setup()
    const row = (await screen.findByText('2027-01-05')).closest('tr') as HTMLElement
    for (const n of [13_500, 86_500, 100_000, 813_500]) expect(within(row).getByText(money(n))).toBeInTheDocument()
    expect(screen.getByText('1,5 % M.V.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Deshacer último' })).not.toBeInTheDocument()
  })

  it('registers the next cuota and undoes it', async () => {
    vi.mocked(api.payDebtInstallment).mockResolvedValue(PAID_ONCE)
    vi.mocked(api.undoDebtEntry).mockResolvedValue(debtDetail())
    setup()
    await screen.findByRole('heading', { name: /Carro/ })
    await click('Registrar pago')
    expect(api.payDebtInstallment).toHaveBeenCalledWith(1, 4)
    expect(await screen.findByText('Cuota 3')).toBeInTheDocument()
    expect(screen.getByText('Abono extraordinario (reduce plazo)')).toBeInTheDocument()
    await click('Deshacer último')
    expect(api.undoDebtEntry).toHaveBeenCalledWith(1)
    await waitFor(() => expect(screen.queryByText('Cuota 3')).not.toBeInTheDocument())
  })

  it('shows why a payment failed', async () => {
    vi.mocked(api.payDebtInstallment).mockRejectedValue(new Error('esa cuota ya no es la siguiente'))
    setup()
    await screen.findByRole('heading', { name: /Carro/ })
    await click('Registrar pago')
    expect(await screen.findByRole('alert')).toHaveTextContent('esa cuota ya no es la siguiente')
  })

  it('records an abono, reducing the plazo unless told otherwise', async () => {
    vi.mocked(api.addDebtAbono).mockResolvedValue(PAID_ONCE)
    setup()
    await screen.findByRole('heading', { name: /Carro/ })
    await click('Abono extraordinario')
    await click('Guardar')
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe el valor del abono')
    fireEvent.change(screen.getByLabelText('Valor del abono'), { target: { value: '50000' } })
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '2027-01-02' } })
    await click('Guardar')
    expect(api.addDebtAbono).toHaveBeenCalledWith(1, 50_000, '2027-01-02', 'plazo')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('edits the debt, sending only the editable fields', async () => {
    vi.mocked(api.updateDebt).mockResolvedValue(debtDetail({ debt: debt({ name: 'Camioneta' }) }))
    setup()
    await screen.findByRole('heading', { name: /Carro/ })
    await click('Editar')
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Camioneta' } })
    await click('Guardar')
    const sent = vi.mocked(api.updateDebt).mock.calls[0][1]
    expect(sent).toMatchObject({ name: 'Camioneta', rate: 1.5, balance: 900_000 })
    expect(sent).not.toHaveProperty('paid')
    expect(await screen.findByRole('heading', { name: /Camioneta/ })).toBeInTheDocument()
  })

  it('deletes after confirming', async () => {
    vi.mocked(api.deleteDebt).mockResolvedValue(undefined)
    setup()
    await screen.findByRole('heading', { name: /Carro/ })
    await click('Eliminar')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Eliminar' }))
    expect(api.deleteDebt).toHaveBeenCalledWith(1)
    expect(await screen.findByText('lista de deudas')).toBeInTheDocument()
  })

  it('warns about a mismatch and offers no payments once paid', async () => {
    vi.mocked(api.getDebt).mockResolvedValue(debtDetail({ debt: debt({ mismatch: true, lastNumber: 9 }) }))
    const view = setup()
    expect(await screen.findByText(/termina en la cuota 9, no en la 12/)).toBeInTheDocument()
    view.unmount()

    vi.mocked(api.getDebt).mockResolvedValue(debtDetail({ debt: debt({ paid: true, balance: 0 }), schedule: [] }))
    setup()
    expect(await screen.findByText('Deuda pagada')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Registrar pago' })).not.toBeInTheDocument()
  })

  it('shows the loading error', async () => {
    vi.mocked(api.getDebt).mockRejectedValue(new Error('no encontrado'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('no encontrado')
  })
})

describe('DebtPage when the screen changes width', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps what was typed in the edit form', async () => {
    const device = stubScreen(true)
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Editar deuda' }))
    const name = screen.getByLabelText('Nombre')
    await userEvent.type(name, ' nuevo')
    const typed = (name as HTMLInputElement).value

    act(() => device.set(false))
    expect(screen.getByLabelText('Nombre')).toHaveValue(typed)
  })
})
