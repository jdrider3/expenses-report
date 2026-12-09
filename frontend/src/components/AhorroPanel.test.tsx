import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { summary } from '../test/fixtures'
import { money } from '../test/format'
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
})
