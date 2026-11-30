import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { summary } from '../test/fixtures'
import { money as formatCOP } from '../test/format'
import SummaryBox from './SummaryBox'

describe('SummaryBox', () => {
  it('shows the saldo and the headline totals from the backend summary', () => {
    const s = summary()
    render(<SummaryBox s={s} />)
    const region = screen.getByRole('region', { name: 'Resumen del mes' })
    expect(region).toHaveTextContent('Saldo del mes')
    expect(region).toHaveTextContent(formatCOP(s.saldoMes))
    expect(region).toHaveTextContent(`Ingresos esperados${formatCOP(s.ingresosEsperados)}`)
    expect(region).toHaveTextContent(`Gastos fijos${formatCOP(s.gastosFijos)}`)
    expect(region).toHaveTextContent(`Otros gastos${formatCOP(s.gastadoFondo)}`)
  })

  it('does not show the informational fund budget as a balance line', () => {
    render(<SummaryBox s={summary()} />)
    expect(screen.queryByText('Aporte fondo común')).not.toBeInTheDocument()
    expect(screen.getByText('ingresos − gastos fijos − otros gastos')).toBeInTheDocument()
  })

  it('does not recompute: renders exactly the saldo it is given', () => {
    render(<SummaryBox s={summary({ saldoMes: 123 })} />)
    expect(screen.getByText(formatCOP(123))).toBeInTheDocument()
  })

  it('highlights a negative saldo', () => {
    render(<SummaryBox s={summary({ saldoMes: -500_000 })} />)
    expect(screen.getByText(formatCOP(-500_000))).toHaveClass('text-red-200')
  })

  it('does not highlight a positive saldo', () => {
    render(<SummaryBox s={summary({ saldoMes: 700_000 })} />)
    expect(screen.getByText(formatCOP(700_000))).not.toHaveClass('text-red-200')
  })
})
