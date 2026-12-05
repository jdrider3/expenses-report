import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Debt } from '../api'
import { debt } from '../test/fixtures'
import { money } from '../test/format'
import { DebtCard } from './DebtCard'

const setup = (d: Debt) => render(<MemoryRouter><ul><DebtCard debt={d} /></ul></MemoryRouter>)

// The tile of a stat: its label's container.
const tile = (label: string) => screen.getByText(label).closest('div')?.parentElement as HTMLElement

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 20, 10, 0))
})
afterEach(() => vi.useRealTimers())

describe('DebtCard', () => {
  it('shows the debt, its entity, balance and a tile per fact', () => {
    setup(debt())
    expect(screen.getByRole('link', { name: 'Carro' })).toHaveAttribute('href', '/deudas/1')
    expect(screen.getByText('Banco Uno')).toBeInTheDocument()
    expect(screen.getByTestId('entity-badge')).toHaveTextContent('U')
    expect(screen.getByText('Saldo').nextSibling).toHaveTextContent(money(900_000))
    expect(within(tile('Cuota')).getByText(money(100_000))).toBeInTheDocument()
    expect(within(tile('Cuotas')).getByText('4 de 12')).toBeInTheDocument()
    expect(within(tile('Cuotas')).getByText('Quedan 9')).toBeInTheDocument()
    expect(within(tile('Próximo pago')).getByText('5 ene 2027')).toBeInTheDocument()
    expect(within(tile('Próximo pago')).getByText('En 16 días')).toBeInTheDocument()
    expect(within(tile('Termina')).getByText('sep 2027')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Avance de Carro' })).toBeInTheDocument()
  })

  it.each([
    ['2026-12-24', 'En 4 días', 'bg-warn-container'],
    ['2026-12-21', 'Mañana', 'bg-warn-container'],
    ['2026-12-20', 'Hoy', 'bg-warn-container'],
    ['2026-12-19', 'Vencida hace 1 día', 'bg-neg/10'],
    ['2026-12-15', 'Vencida hace 5 días', 'bg-neg/10'],
  ])('highlights a payment due %s as "%s"', (nextDate, text, cls) => {
    setup(debt({ nextDate }))
    expect(within(tile('Próximo pago')).getByText(text)).toBeInTheDocument()
    expect(tile('Próximo pago')).toHaveClass(cls)
  })

  it('says when only the last cuota is left', () => {
    setup(debt({ nextNumber: 12 }))
    expect(screen.getByText('Queda 1')).toBeInTheDocument()
  })

  it('marks a paid debt and leaves out the payment facts', () => {
    setup(debt({ paid: true, balance: 0, entity: '', nextDate: '', endDate: '' }))
    expect(screen.getByText('Pagada')).toBeInTheDocument()
    expect(screen.queryByTestId('entity-badge')).not.toBeInTheDocument()
    expect(screen.queryByText('Saldo')).not.toBeInTheDocument()
    expect(screen.queryByText('Próximo pago')).not.toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Avance de Carro' })).toHaveAttribute('aria-valuenow', '100')
  })
})

describe('DebtCard inside an entity panel', () => {
  it('leaves the entity out', () => {
    render(<MemoryRouter><ul><DebtCard debt={debt()} showEntity={false} /></ul></MemoryRouter>)
    expect(screen.queryByText('Banco Uno')).not.toBeInTheDocument()
    expect(screen.queryByTestId('entity-badge')).not.toBeInTheDocument()
  })
})
