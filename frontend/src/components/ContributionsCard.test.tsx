import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { contribution, summary } from '../test/fixtures'
import { money as formatCOP } from '../test/format'
import ContributionsCard from './ContributionsCard'

const contributions = [contribution(), contribution({ id: 2, quincena: 2, amount: 1_500_000 })]
const setup = () => render(<ContributionsCard contributions={contributions} summary={summary()} />)

describe('ContributionsCard', () => {
  it('shows both quincenas and the fund budget from the summary', () => {
    setup()
    const card = screen.getByRole('region', { name: 'Aportes quincenales (Fondo común)' })
    expect(within(card).getByText('Aporte Quincena 1').closest('tr')).toHaveTextContent(formatCOP(1_650_000))
    expect(within(card).getByText('Aporte Quincena 2').closest('tr')).toHaveTextContent(formatCOP(1_500_000))
    expect(card).toHaveTextContent(formatCOP(3_300_000))
  })

  it('is information only: no inputs and no save buttons', () => {
    setup()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('tells the user the amounts were fixed when the month was created', () => {
    setup()
    expect(screen.getByText('Definidos al crear el mes; no cambian.')).toBeInTheDocument()
  })
})
