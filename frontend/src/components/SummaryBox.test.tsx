import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
    expect(screen.getByRole('button', { name: /Saldo del mes/ })).toHaveAttribute('title', 'ingresos − gastos fijos − gastos del día a día − ahorro fijo')
    expect(box()).not.toHaveTextContent('ingresos − gastos fijos − gastos del día a día − ahorro fijo')
    expect(screen.getByText('Ingresos esperados').parentElement).toHaveTextContent(`+ ${formatCOP(s.ingresosEsperados)}`)
    expect(screen.getByText('Gastos fijos').parentElement).toHaveTextContent(`− ${formatCOP(s.gastosFijos)}`)
    expect(screen.getByText('Gastos del día a día').parentElement).toHaveTextContent(`− ${formatCOP(s.gastadoFondo)}`)
    expect(screen.queryByText('Ahorro fijo')).not.toBeInTheDocument()
  })

  it('tells what comes in and what goes out by colour and by sign', () => {
    render(<SummaryBox s={summary()} />)
    expect(screen.getByText('Ingresos esperados')).toHaveClass('text-ok')
    expect(screen.getByText('Gastos fijos')).toHaveClass('text-neg')
    expect(screen.getByText('Gastos del día a día')).toHaveClass('text-neg')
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
    expect(screen.getByRole('button', { name: /Saldo del mes/ })).toHaveClass('text-red-200')
  })

  it('does not highlight a positive saldo', () => {
    render(<SummaryBox s={summary({ saldoMes: 700_000 })} />)
    expect(screen.getByRole('button', { name: /Saldo del mes/ })).not.toHaveClass('text-red-200')
  })

  it('shows the calculation with the numbers only when the saldo is clicked, and hides it again', async () => {
    const s = summary()
    render(<SummaryBox s={s} />)
    const button = screen.getByRole('button', { name: /Saldo del mes/ })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('region', { name: 'Cálculo del saldo' })).not.toBeInTheDocument()
    await userEvent.click(button)
    const calc = within(screen.getByRole('region', { name: 'Cálculo del saldo' }))
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(calc.getByText('Ingresos esperados').nextElementSibling).toHaveTextContent(formatCOP(s.ingresosEsperados))
    expect(calc.getByText('− Gastos fijos').nextElementSibling).toHaveTextContent(formatCOP(s.gastosFijos))
    expect(calc.getByText('− Gastos del día a día').nextElementSibling).toHaveTextContent(formatCOP(s.gastadoFondo))
    expect(calc.getByText('− Ahorro fijo').nextElementSibling).toHaveTextContent(formatCOP(s.ahorroFijo))
    expect(calc.getByText('Saldo del mes').nextElementSibling).toHaveTextContent(formatCOP(s.saldoMes))
    await userEvent.click(button)
    expect(screen.queryByRole('region', { name: 'Cálculo del saldo' })).not.toBeInTheDocument()
  })

  it('closes the calculation with Escape', async () => {
    render(<SummaryBox s={summary()} />)
    await userEvent.click(screen.getByRole('button', { name: /Saldo del mes/ }))
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Cálculo del saldo' })).not.toBeInTheDocument()
  })
})
