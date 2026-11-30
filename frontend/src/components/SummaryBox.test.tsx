import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { summary } from '../test/fixtures'
import { money as formatCOP } from '../test/format'
import SummaryBox from './SummaryBox'

describe('SummaryBox', () => {
  it('shows the saldo and the headline totals from the backend summary', () => {
    const s = summary()
    render(<SummaryBox s={s} ahorro={500_000} meta={5_000_000} />)
    const region = screen.getByRole('region', { name: 'Resumen del mes' })
    expect(region).toHaveTextContent('Saldo del mes')
    expect(region).toHaveTextContent(formatCOP(s.saldoMes))
    expect(region).toHaveTextContent(`Ingresos esperados${formatCOP(s.ingresosEsperados)}`)
    expect(region).toHaveTextContent(`Gastos fijos${formatCOP(s.gastosFijos)}`)
    expect(region).toHaveTextContent(`Otros gastos${formatCOP(s.gastadoFondo)}`)
  })

  it('does not show the informational fund budget as a balance line', () => {
    render(<SummaryBox s={summary()} ahorro={0} meta={0} />)
    expect(screen.queryByText('Aporte fondo común')).not.toBeInTheDocument()
    expect(screen.getByText('ingresos − gastos fijos − otros gastos')).toBeInTheDocument()
  })

  it('shows the Ahorro next to the Saldo, with the goal when there is one', () => {
    render(<SummaryBox s={summary()} ahorro={1_200_000} meta={5_000_000} />)
    const region = screen.getByRole('region', { name: 'Resumen del mes' })
    expect(region).toHaveTextContent(`Ahorro${formatCOP(1_200_000)}meta ${formatCOP(5_000_000)}`)
  })

  it('does not show a goal when none is set', () => {
    render(<SummaryBox s={summary()} ahorro={1_200_000} meta={0} />)
    expect(screen.getByRole('region', { name: 'Resumen del mes' })).not.toHaveTextContent('meta')
  })

  it('does not recompute: renders exactly the saldo it is given', () => {
    render(<SummaryBox s={summary({ saldoMes: 123 })} ahorro={0} meta={0} />)
    expect(screen.getByText(formatCOP(123))).toBeInTheDocument()
  })

  it('highlights a negative saldo', () => {
    render(<SummaryBox s={summary({ saldoMes: -500_000 })} ahorro={0} meta={0} />)
    expect(screen.getByText(formatCOP(-500_000))).toHaveClass('text-red-200')
  })

  it('does not highlight a positive saldo', () => {
    render(<SummaryBox s={summary({ saldoMes: 700_000 })} ahorro={0} meta={0} />)
    expect(screen.getByText(formatCOP(700_000))).not.toHaveClass('text-red-200')
  })
})
