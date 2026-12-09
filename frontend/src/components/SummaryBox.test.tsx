import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { summary } from '../test/fixtures'
import { money as formatCOP } from '../test/format'
import SummaryBox from './SummaryBox'

const box = () => screen.getByRole('region', { name: 'Resumen del mes' })

describe('SummaryBox', () => {
  it('shows the saldo and the headline totals from the backend summary', () => {
    const s = summary()
    render(<SummaryBox s={s} />)
    expect(box()).toHaveTextContent('Saldo del mes')
    expect(box()).toHaveTextContent(formatCOP(s.saldoMes))
    expect(box()).toHaveTextContent('ingresos − gastos fijos − otros gastos − ahorro fijo')
    expect(screen.getByText('Ingresos esperados').parentElement).toHaveTextContent(`+ ${formatCOP(s.ingresosEsperados)}`)
    expect(screen.getByText('Gastos fijos').parentElement).toHaveTextContent(`− ${formatCOP(s.gastosFijos)}`)
    expect(screen.getByText('Otros gastos').parentElement).toHaveTextContent(`− ${formatCOP(s.gastadoFondo)}`)
    expect(screen.queryByText('Ahorro fijo')).not.toBeInTheDocument()
  })

  it('tells what comes in and what goes out by colour and by sign', () => {
    render(<SummaryBox s={summary()} />)
    expect(screen.getByText('Ingresos esperados')).toHaveClass('text-ok')
    expect(screen.getByText('Gastos fijos')).toHaveClass('text-neg')
    expect(screen.getByText('Otros gastos')).toHaveClass('text-neg')
  })

  it('does not show the informational fund budget as a balance line', () => {
    render(<SummaryBox s={summary()} />)
    expect(screen.queryByText('Aporte fondo común')).not.toBeInTheDocument()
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
