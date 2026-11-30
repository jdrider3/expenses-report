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
    const card = screen.getByRole('region', { name: 'Presupuesto para Otros gastos' })
    expect(within(card).getByText('Aporte Quincena 1').closest('tr')).toHaveTextContent(formatCOP(1_650_000))
    expect(within(card).getByText('Aporte Quincena 2').closest('tr')).toHaveTextContent(formatCOP(1_500_000))
    expect(card).toHaveTextContent(formatCOP(3_300_000))
  })

  it('is information only: no inputs and no save buttons', () => {
    setup()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('says it is the budget available for Otros gastos, fixed at creation', () => {
    setup()
    expect(screen.getByText('Presupuesto disponible para Otros gastos. Definido al crear el mes; no cambia.')).toBeInTheDocument()
  })

  it('shows a single monthly aporte when the month has one contribution', () => {
    render(<ContributionsCard contributions={[contribution({ amount: 3_000_000 })]} summary={summary({ presupuestoFondo: 3_000_000 })} />)
    expect(screen.getByText('Aporte mensual').closest('tr')).toHaveTextContent(formatCOP(3_000_000))
    expect(screen.queryByText('Aporte Quincena 1')).not.toBeInTheDocument()
  })
})
