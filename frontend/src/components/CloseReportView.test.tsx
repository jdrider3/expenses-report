import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CloseReport } from '../api'
import { summary } from '../test/fixtures'
import { money } from '../test/format'
import { CloseReportView } from './CloseReportView'

const report = (over: Partial<CloseReport> = {}): CloseReport => ({
  summary: summary({ saldoMes: 1_200_000 }),
  destination: 'Ahorro',
  ahorroBase: 500_000, ahorroCierre: 1_700_000, ahorroMeta: 5_000_000,
  pendingIncomes: [],
  ...over,
})

describe('CloseReportView', () => {
  it('shows the month numbers, the final saldo and the Ahorro against the goal', () => {
    render(<CloseReportView report={report()} />)
    expect(screen.getByText('Saldo final').closest('div')).toHaveTextContent(money(1_200_000))
    expect(screen.getByText('Ahorro fijo').nextElementSibling).toHaveTextContent(money(500_000))
    expect(screen.getByText('Ahorro al cierre').nextElementSibling).toHaveTextContent(money(1_700_000))
    expect(screen.getByText('Meta de ahorro').nextElementSibling).toHaveTextContent(money(5_000_000))
  })

  it('says where the saldo went', () => {
    const { rerender } = render(<CloseReportView report={report()} />)
    expect(screen.getByText('El saldo se envió a Ahorro')).toBeInTheDocument()
    rerender(<CloseReportView report={report({ destination: 'Siguiente' })} />)
    expect(screen.getByText('El saldo se envió al saldo del mes siguiente')).toBeInTheDocument()
  })

  it('omits the goal when none was set', () => {
    render(<CloseReportView report={report({ ahorroMeta: 0 })} />)
    expect(screen.queryByText('Meta de ahorro')).not.toBeInTheDocument()
  })

  it('lists the incomes that were still pending', () => {
    render(<CloseReportView report={report({ pendingIncomes: ['Bono', 'Extra'] })} />)
    expect(screen.getByText(/seguían pendientes al cerrar: Bono, Extra/)).toBeInTheDocument()
  })

  it('shows no pending-incomes note when there are none', () => {
    render(<CloseReportView report={report()} />)
    expect(screen.queryByText(/seguían pendientes/)).not.toBeInTheDocument()
  })

  it('flags an exceeded Gastos del día a día budget and a negative saldo', () => {
    render(<CloseReportView report={report({ summary: summary({ disponibleFondo: -1, saldoMes: -300_000 }), destination: 'Siguiente' })} />)
    expect(screen.getByText(/Excedido/)).toBeInTheDocument()
    expect(screen.getByText(money(-300_000))).toHaveClass('text-neg')
  })

  it('does not flag Excedido when the budget was respected', () => {
    render(<CloseReportView report={report()} />)
    expect(screen.queryByText(/Excedido/)).not.toBeInTheDocument()
  })
})
