import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type DebtDetail } from '../../api'
import { CUOTAS_SHOWN } from './PhoneDebt'
import { debt, debtDetail } from '../../test/fixtures'
import { money } from '../../test/format'
import { stubScreen } from '../../test/screen'
import { ReadOnlyContext } from '../../ui/readOnly'
import DebtPage from '../../pages/DebtPage'
import DebtsPage from '../../pages/DebtsPage'

vi.mock('../../api', () => ({
  api: {
    getDebt: vi.fn(), updateDebt: vi.fn(), deleteDebt: vi.fn(), payDebtInstallment: vi.fn(), addDebtAbono: vi.fn(),
    undoDebtEntry: vi.fn(), listDebts: vi.fn(), createDebt: vi.fn(),
  },
}))

const row = (number: number) => ({ date: '2027-01-05', number, interest: 13_500, principal: 86_500, insurance: 2_000, payment: 102_000, balance: 813_500 })
const PAID_ONCE = debtDetail({
  debt: debt({ nextNumber: 5 }), schedule: [row(5)], canUndo: true,
  history: [{ id: 1, kind: 'cuota', date: '2027-01-05', number: 4, amount: 102_000, interest: 13_500, strategy: '' }],
})

async function setup(detail: DebtDetail = debtDetail({ schedule: [row(4)] }), readOnly = false) {
  vi.mocked(api.getDebt).mockResolvedValue(detail)
  render(
    <MemoryRouter initialEntries={['/deudas/1']}>
      <ReadOnlyContext.Provider value={readOnly}>
        <Routes>
          <Route path="/deudas/:id" element={<DebtPage />} />
          <Route path="/deudas" element={<p>lista de deudas</p>} />
        </Routes>
      </ReadOnlyContext.Provider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { level: 1, name: detail.debt.name })
}

const click = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
const sheet = (name: string) => within(screen.getByRole('dialog', { name }))

beforeEach(() => { vi.clearAllMocks(); stubScreen(true) })
afterEach(() => vi.unstubAllGlobals())

describe('a debt on a phone', () => {
  it('has one line per cuota instead of a table, with its parts behind a tap', async () => {
    await setup()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const line = screen.getByRole('button', { name: /Cuota 4 · 5 ene 2027/ })
    expect(screen.queryByText('Saldo después')).not.toBeInTheDocument()
    await userEvent.click(line)
    expect(line).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Saldo después').nextElementSibling).toHaveTextContent(money(813_500))
    await userEvent.click(line)
    expect(screen.queryByText('Saldo después')).not.toBeInTheDocument()
  })

  it('shows the first cuotas and the rest on request', async () => {
    await setup(debtDetail({ schedule: Array.from({ length: CUOTAS_SHOWN + 3 }, (_, i) => row(4 + i)) }))
    const lines = () => within(screen.getByRole('region', { name: 'Tabla de amortización' })).getAllByRole('listitem')
    expect(lines()).toHaveLength(CUOTAS_SHOWN)
    await click('Ver las 3 restantes')
    expect(lines()).toHaveLength(CUOTAS_SHOWN + 3)
    await click('Ver menos')
    expect(lines()).toHaveLength(CUOTAS_SHOWN)
  })

  it('records a payment only after showing what it is, and can take it back', async () => {
    vi.mocked(api.payDebtInstallment).mockResolvedValue(PAID_ONCE)
    vi.mocked(api.undoDebtEntry).mockResolvedValue(debtDetail({ schedule: [row(4)] }))
    await setup()
    await click('Registrar pago')
    expect(api.payDebtInstallment).not.toHaveBeenCalled()
    expect(sheet('Registrar pago').getByText(/cuota 4 de 12/)).toBeInTheDocument()
    await userEvent.click(sheet('Registrar pago').getByRole('button', { name: /Confirmar pago/ }))
    expect(api.payDebtInstallment).toHaveBeenCalledWith(1, 4)
    expect(screen.getByRole('status')).toHaveTextContent('Cuota 4 registrada')
    await click('Deshacer')
    expect(api.undoDebtEntry).toHaveBeenCalledWith(1)
    expect(screen.queryByRole('region', { name: 'Historial' })).not.toBeInTheDocument()
  })

  it('stops offering to take back the payment once something else is recorded', async () => {
    vi.mocked(api.payDebtInstallment).mockResolvedValue(PAID_ONCE)
    vi.mocked(api.addDebtAbono).mockResolvedValue({
      ...PAID_ONCE,
      history: [{ id: 2, kind: 'abono', date: '2027-01-06', number: 0, amount: 500_000, interest: 0, strategy: 'plazo' }, ...PAID_ONCE.history],
    })
    await setup()
    await click('Registrar pago')
    await userEvent.click(sheet('Registrar pago').getByRole('button', { name: /Confirmar pago/ }))
    await click('Abono extraordinario')
    await userEvent.type(sheet('Abono extraordinario').getByLabelText('Valor del abono'), '500000')
    await userEvent.click(sheet('Abono extraordinario').getByRole('button', { name: 'Guardar' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('does not carry the undo bar over to another debt', async () => {
    vi.mocked(api.getDebt).mockImplementation(async (id) => (id === 1 ? debtDetail({ schedule: [row(4)] }) : { ...PAID_ONCE, debt: debt({ id: 2, name: 'Moto' }) }))
    vi.mocked(api.payDebtInstallment).mockResolvedValue(PAID_ONCE)
    render(
      <MemoryRouter initialEntries={['/deudas/1']}>
        <Link to="/deudas/2">otra deuda</Link>
        <Routes><Route path="/deudas/:id" element={<DebtPage />} /></Routes>
      </MemoryRouter>,
    )
    await userEvent.click(await screen.findByRole('button', { name: 'Registrar pago' }))
    await userEvent.click(sheet('Registrar pago').getByRole('button', { name: /Confirmar pago/ }))
    expect(screen.getByRole('status')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'otra deuda' }))
    await screen.findByRole('heading', { level: 1, name: 'Moto' })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('keeps the sheet open and says why a payment failed', async () => {
    vi.mocked(api.payDebtInstallment).mockRejectedValue(new Error('esa cuota ya no es la siguiente'))
    await setup()
    await click('Registrar pago')
    await userEvent.click(sheet('Registrar pago').getByRole('button', { name: /Confirmar pago/ }))
    expect(sheet('Registrar pago').getByRole('alert')).toHaveTextContent('esa cuota ya no es la siguiente')
    await userEvent.click(sheet('Registrar pago').getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('asks before undoing from the history, and says why it could not', async () => {
    vi.mocked(api.undoDebtEntry).mockRejectedValue(new Error('sin conexión'))
    await setup(PAID_ONCE)
    await click('Deshacer último')
    await userEvent.click(sheet('Deshacer el último movimiento').getByRole('button', { name: 'Cancelar' }))
    expect(api.undoDebtEntry).not.toHaveBeenCalled()
    await click('Deshacer último')
    await userEvent.click(sheet('Deshacer el último movimiento').getByRole('button', { name: 'Deshacer' }))
    expect(screen.getByRole('alert')).toHaveTextContent('sin conexión')
  })

  it('opens the abono and edit forms, and deletes after asking', async () => {
    vi.mocked(api.deleteDebt).mockResolvedValue(undefined)
    await setup()
    await click('Abono extraordinario')
    await userEvent.click(sheet('Abono extraordinario').getByRole('button', { name: 'Cancelar' }))
    await click('Editar deuda')
    await userEvent.click(sheet('Editar deuda').getByRole('button', { name: 'Cancelar' }))
    await click('Eliminar deuda')
    await userEvent.click(sheet('Confirmar eliminación').getByRole('button', { name: 'Eliminar' }))
    expect(screen.getByText('lista de deudas')).toBeInTheDocument()
  })

  it('offers no changes on a view-only board', async () => {
    await setup(PAID_ONCE, true)
    expect(screen.queryByRole('button', { name: /Registrar|Abono|Deshacer|Editar|Eliminar/ })).not.toBeInTheDocument()
  })

  it('warns about a mismatch and offers no payment once paid', async () => {
    await setup(debtDetail({ debt: debt({ paid: true, balance: 0, mismatch: true, lastNumber: 9, entity: '' }), schedule: [] }))
    expect(screen.getByText('Deuda pagada')).toBeInTheDocument()
    expect(screen.getByText(/termina en la cuota 9/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Registrar pago' })).not.toBeInTheDocument()
  })
})

describe('the debts on a phone', () => {
  it('adds a debt from a floating button', async () => {
    vi.mocked(api.listDebts).mockResolvedValue({ debts: [], totalBalance: 0, totalOriginal: 0, totalMonthly: 0 })
    render(<MemoryRouter><DebtsPage /></MemoryRouter>)
    await click('Agregar deuda')
    expect(screen.getByRole('dialog', { name: 'Nueva deuda' })).toBeInTheDocument()
  })
})
