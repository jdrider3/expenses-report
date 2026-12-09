import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { summary } from '../test/fixtures'
import { money, moneyValue } from '../test/format'
import { ReadOnlyContext } from '../ui/readOnly'
import { AhorroPanel } from './AhorroPanel'

const panel = () => screen.getByRole('region', { name: 'Meta de ahorro' })

describe('AhorroPanel', () => {
  it('shows how far the month gets toward the goal and what is missing', () => {
    render(<AhorroPanel s={summary({ ahorroFijo: 200_000, saldoMes: 300_000, ahorroPosible: 500_000, metaAhorro: 800_000, porcentajeMeta: 63 })} />)
    expect(panel()).toHaveTextContent('63% de la meta')
    expect(screen.getByRole('progressbar', { name: 'Avance hacia la meta' })).toHaveAttribute('aria-valuenow', '63')
    expect(screen.getByText('Ahorro fijo (ya apartado)').nextElementSibling).toHaveTextContent(money(200_000))
    expect(screen.getByText('Saldo del mes').nextElementSibling).toHaveTextContent(money(300_000))
    expect(screen.getByText('Ahorro posible').nextElementSibling).toHaveTextContent(money(500_000))
    expect(screen.getByText('Meta').nextElementSibling).toHaveTextContent(money(800_000))
    expect(panel()).toHaveTextContent(`Te faltan ${money(300_000)} para la meta`)
  })

  it('shows the real percent when it is over the goal, with a full bar', () => {
    render(<AhorroPanel s={summary({ ahorroPosible: 1_500_000, metaAhorro: 1_000_000, porcentajeMeta: 150 })} />)
    expect(panel()).toHaveTextContent('150% de la meta')
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    expect(panel()).toHaveTextContent(`alcanzas la meta y te sobran ${money(500_000)}`)
  })

  it('says the goal is reached when it is met exactly', () => {
    render(<AhorroPanel s={summary({ ahorroPosible: 1_000_000, metaAhorro: 1_000_000, porcentajeMeta: 100 })} />)
    expect(panel()).toHaveTextContent('Con lo que llevas alcanzas la meta.')
    expect(panel()).not.toHaveTextContent('te sobran')
  })

  it('marks a negative saldo', () => {
    render(<AhorroPanel s={summary({ saldoMes: -100_000, ahorroPosible: 0, porcentajeMeta: 0 })} />)
    expect(screen.getByText('Saldo del mes').nextElementSibling).toHaveClass('text-neg')
  })

  it('asks for a goal when there is none', () => {
    render(<AhorroPanel s={summary({ metaAhorro: 0, porcentajeMeta: 0 })} />)
    expect(panel()).toHaveTextContent('Aún no defines una meta de ahorro')
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('changes the goal in place when it can be edited', async () => {
    const onGoal = vi.fn().mockResolvedValue(undefined)
    render(<AhorroPanel s={summary({ metaAhorro: 800_000 })} onGoalChange={onGoal} />)
    expect(screen.queryByLabelText('meta de ahorro')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear meta de ahorro' }))
    expect(screen.getByText(/Los demás meses y la meta de Plantillas no cambian/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear' }))
    const input = screen.getByLabelText('meta de ahorro')
    expect(input).toHaveValue(moneyValue(800_000))
    await userEvent.clear(input)
    await userEvent.type(input, '1200000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onGoal).toHaveBeenCalledWith(1_200_000)
  })

  it('sets a first goal when there is none', async () => {
    const onGoal = vi.fn().mockResolvedValue(undefined)
    render(<AhorroPanel s={summary({ metaAhorro: 0, porcentajeMeta: 0 })} onGoalChange={onGoal} />)
    await userEvent.type(screen.getByLabelText('meta de ahorro'), '500000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onGoal).toHaveBeenCalledWith(500_000)
  })

  it('shows the goal as text when it cannot be edited, in a month or in a board shared for viewing', () => {
    const { rerender } = render(<AhorroPanel s={summary({ metaAhorro: 800_000 })} />)
    expect(screen.queryByLabelText('meta de ahorro')).not.toBeInTheDocument()
    rerender(<ReadOnlyContext.Provider value><AhorroPanel s={summary({ metaAhorro: 800_000 })} onGoalChange={vi.fn()} /></ReadOnlyContext.Provider>)
    expect(screen.queryByLabelText('meta de ahorro')).not.toBeInTheDocument()
    rerender(<ReadOnlyContext.Provider value><AhorroPanel s={summary({ metaAhorro: 0 })} onGoalChange={vi.fn()} /></ReadOnlyContext.Provider>)
    expect(screen.queryByLabelText('meta de ahorro')).not.toBeInTheDocument()
  })
})
