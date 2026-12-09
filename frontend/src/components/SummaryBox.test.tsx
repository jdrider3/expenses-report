import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { summary } from '../test/fixtures'
import { money as formatCOP, moneyValue } from '../test/format'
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
    expect(screen.getByText('Ahorro fijo').parentElement).toHaveTextContent(formatCOP(s.ahorroFijo))
  })

  it('tells what comes in, what goes out and what is set aside by colour and by sign', () => {
    render(<SummaryBox s={summary()} />)
    expect(screen.getByText('Ingresos esperados')).toHaveClass('text-ok')
    expect(screen.getByText('Gastos fijos')).toHaveClass('text-neg')
    expect(screen.getByText('Otros gastos')).toHaveClass('text-neg')
    expect(screen.getByText('Ahorro fijo')).toHaveClass('text-save')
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

  it('shows the fixed Ahorro as text when it cannot be changed', () => {
    render(<SummaryBox s={summary()} />)
    expect(screen.queryByLabelText('ahorro fijo')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Desbloquear ahorro fijo' })).not.toBeInTheDocument()
  })

  it('keeps the fixed Ahorro locked until the padlock is confirmed, then saves a change', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    render(<SummaryBox s={summary({ ahorroFijo: 500_000 })} onSavingsChange={onSave} />)
    expect(screen.queryByLabelText('ahorro fijo')).not.toBeInTheDocument()
    expect(screen.getByText('Ahorro fijo').parentElement).toHaveTextContent(formatCOP(500_000))
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear ahorro fijo' }))
    expect(screen.getByText(/cambiarlo cambia el saldo/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear' }))
    const input = screen.getByLabelText('ahorro fijo')
    expect(input).toHaveValue(moneyValue(500_000))
    await userEvent.clear(input)
    await userEvent.type(input, '750000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onSave).toHaveBeenCalledWith(750_000)
  })
})
