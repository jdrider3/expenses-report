import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { contribution, summary } from '../test/fixtures'
import { money as formatCOP, signed } from '../test/format'
import ContributionsCard from './ContributionsCard'

const contributions = [contribution(), contribution({ id: 2, quincena: 2, amount: 1_500_000 })]
const setup = () => render(<ContributionsCard contributions={contributions} summary={summary()} />)

describe('ContributionsCard', () => {
  it('shows both quincenas and the fund budget from the summary', () => {
    setup()
    const card = screen.getByRole('region', { name: 'Presupuesto para Gastos del día a día' })
    expect(within(card).getByText('Presupuesto quincena 1').closest('tr')).toHaveTextContent(formatCOP(1_650_000))
    expect(within(card).getByText('Presupuesto quincena 2').closest('tr')).toHaveTextContent(formatCOP(1_500_000))
    expect(card).toHaveTextContent(formatCOP(3_300_000))
  })

  it('is labelled Informativo and shows the available amount with a progress bar', () => {
    render(<ContributionsCard contributions={contributions} summary={summary({ presupuestoFondo: 1000, disponibleFondo: 800 })} />)
    expect(screen.getByText('Informativo')).toBeInTheDocument()
    const bar = screen.getByRole('progressbar', { name: 'Presupuesto disponible' })
    expect(bar).toHaveAttribute('aria-valuenow', '80')
    expect(bar.firstElementChild).toHaveClass('bg-ok')
    expect(screen.getByText(formatCOP(800))).toHaveClass('text-ok')
  })

  it.each([
    [400, 40, 'bg-warn', 'text-warn'],
    [50, 5, 'bg-neg', 'text-neg'],
    [-200, 0, 'bg-neg', 'font-semibold'],
  ])('colors the bar by remaining budget: %i available', (disponible, percent, bar, text) => {
    render(<ContributionsCard contributions={contributions} summary={summary({ presupuestoFondo: 1000, disponibleFondo: disponible })} />)
    const progress = screen.getByRole('progressbar')
    expect(progress).toHaveAttribute('aria-valuenow', String(percent))
    expect(progress.firstElementChild).toHaveClass(bar)
    expect(screen.getByText(signed(disponible))).toHaveClass(text)
  })

  it('shows an empty bar and no color when there is no budget', () => {
    render(<ContributionsCard contributions={[]} summary={summary({ presupuestoFondo: 0, disponibleFondo: 0 })} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  })

  it('is information only: no inputs and no save buttons', () => {
    setup()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('says it is the budget available for Gastos del día a día, fixed at creation', () => {
    setup()
    expect(screen.getByText('Presupuesto disponible para Gastos del día a día. Definido al crear el mes; no cambia.')).toBeInTheDocument()
  })

  it('shows a single monthly aporte when the month has one contribution', () => {
    render(<ContributionsCard contributions={[contribution({ amount: 3_000_000 })]} summary={summary({ presupuestoFondo: 3_000_000 })} />)
    expect(screen.getByText('Presupuesto').closest('tr')).toHaveTextContent(formatCOP(3_000_000))
    expect(screen.queryByText('Presupuesto quincena 1')).not.toBeInTheDocument()
  })
})
