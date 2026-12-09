import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { debt, debtDetail, monthDetail } from '../test/fixtures'
import { ReadOnlyContext } from '../ui/readOnly'
import DebtPage from './DebtPage'
import DebtsPage from './DebtsPage'
import MonthPage from './MonthPage'
import MonthsPage from './MonthsPage'
import TemplatesPage from './TemplatesPage'

vi.mock('../api', () => ({
  api: {
    getMonth: vi.fn(), listMonths: vi.fn(), getFundSettings: vi.fn(), getSavingsSettings: vi.fn(), listFixedTemplates: vi.fn(),
    listIncomeTemplates: vi.fn(), listDebts: vi.fn(), getDebt: vi.fn(),
  },
}))

const view = (page: ReactNode) =>
  render(
    <ReadOnlyContext.Provider value>
      <MemoryRouter initialEntries={['/x/1']}>
        <Routes><Route path="/x/:id" element={page} /></Routes>
      </MemoryRouter>
    </ReadOnlyContext.Provider>,
  )
// Nothing to type in, choose or press.
const noControls = () => {
  for (const role of ['button', 'textbox', 'combobox', 'checkbox', 'spinbutton']) {
    // The saldo only opens its calculation: it changes nothing.
    expect(screen.queryAllByRole(role).filter((el) => !/^Saldo del mes/.test(el.getAttribute('aria-label') ?? ''))).toEqual([])
  }
  expect(document.querySelector('input')).toBeNull()
}

beforeEach(() => {
  vi.mocked(api.getMonth).mockResolvedValue(monthDetail())
  vi.mocked(api.listMonths).mockResolvedValue([{ id: 1, year: 2026, month: 12, savingsBase: 0 }])
  vi.mocked(api.getFundSettings).mockResolvedValue({ frequency: 'Quincenal', aporte1: 100, aporte2: 200 })
  vi.mocked(api.getSavingsSettings).mockResolvedValue({ defaultBase: 5, goal: 9 })
  vi.mocked(api.listFixedTemplates).mockResolvedValue([{ id: 1, category: 'Vivienda', concept: 'Arriendo', dueDay: 3, defaultAmount: 10, active: true }])
  vi.mocked(api.listIncomeTemplates).mockResolvedValue([{ id: 1, source: 'Salario', defaultAmount: 20, active: false }])
  vi.mocked(api.listDebts).mockResolvedValue({ debts: [debt()], totalBalance: 1, totalOriginal: 2, totalMonthly: 3 })
  vi.mocked(api.getDebt).mockResolvedValue(debtDetail({ canUndo: true }))
})

describe('a board shared for viewing', () => {
  it('shows a month without controls', async () => {
    view(<MonthPage />)
    expect(await screen.findByText('Arriendo')).toBeInTheDocument()
    expect(screen.getByText('2026-12-03')).toBeInTheDocument()
    noControls()
  })

  it('does not offer to reopen a closed month', async () => {
    vi.mocked(api.getMonth).mockResolvedValue(monthDetail({ month: { id: 1, year: 2026, month: 12, savingsBase: 0, closedAt: '2026-12-31 10:00:00' } }))
    view(<MonthPage />)
    expect(await screen.findByText(/Mes cerrado/)).toBeInTheDocument()
    noControls()
  })

  it('lists months without creating or deleting', async () => {
    view(<MonthsPage />)
    expect(await screen.findByRole('link', { name: /2026/ })).toBeInTheDocument()
    noControls()
  })

  it('shows the plantillas as text', async () => {
    view(<TemplatesPage />)
    expect(await screen.findByText('Salario')).toBeInTheDocument()
    expect(await screen.findByText(/Quincenal:/)).toBeInTheDocument()
    noControls()
  })

  it('shows debts without changes', async () => {
    view(<DebtsPage />)
    expect(await screen.findByRole('link', { name: 'Carro' })).toBeInTheDocument()
    noControls()
  })

  it('shows one debt without changes', async () => {
    view(<DebtPage />)
    expect(await screen.findByText('Saldo actual')).toBeInTheDocument()
    noControls()
  })
})
