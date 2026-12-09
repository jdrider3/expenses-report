import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { summary } from '../test/fixtures'
import { money, moneyValue } from '../test/format'
import { ReadOnlyContext } from '../ui/readOnly'
import { AhorroPanel } from './AhorroPanel'

const panel = () => screen.getByRole('region', { name: 'Meta de ahorro' })

describe('AhorroPanel', () => {
  it('shows how far the month gets toward the goal and what is missing', () => {
    render(<AhorroPanel s={summary({ ahorroFijo: 200_000, saldoMes: 300_000, ahorroPosible: 500_000, metaAhorro: 800_000, porcentajeMeta: 63 })} />)
    expect(panel()).toHaveTextContent('63% de la meta')
    expect(screen.getByRole('progressbar', { name: 'Avance hacia la meta' })).toHaveAttribute('aria-valuenow', '63')
    expect(screen.getByText('Ahorro fijo').nextElementSibling).toHaveTextContent(money(200_000))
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

  it('changes the goal in place when it can be edited', async () => {
    const onGoal = vi.fn().mockResolvedValue(undefined)
    render(<AhorroPanel s={summary({ metaAhorro: 800_000 })} onGoalChange={onGoal} />)
    expect(screen.queryByLabelText('meta de ahorro')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear meta de ahorro' }))
    expect(screen.getByText(/Los demás meses y la meta de Plantillas no cambian/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear' }))
    const input = screen.getByLabelText('meta de ahorro')
    expect(input).toHaveValue(moneyValue(800_000))
    await userEvent.clear(input)
    await userEvent.type(input, '1200000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onGoal).toHaveBeenCalledWith(1_200_000)
  })

  it('sets a first goal when there is none', async () => {
    const onGoal = vi.fn().mockResolvedValue(undefined)
    render(<AhorroPanel s={summary({ metaAhorro: 0, porcentajeMeta: 0 })} onGoalChange={onGoal} />)
    await userEvent.type(screen.getByLabelText('meta de ahorro'), '500000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onGoal).toHaveBeenCalledWith(500_000)
  })

  it('shows the goal as text when it cannot be edited, in a month or in a board shared for viewing', () => {
    const { rerender } = render(<AhorroPanel s={summary({ metaAhorro: 800_000 })} />)
    expect(screen.queryByLabelText('meta de ahorro')).not.toBeInTheDocument()
    rerender(<ReadOnlyContext.Provider value><AhorroPanel s={summary({ metaAhorro: 800_000 })} onGoalChange={vi.fn()} /></ReadOnlyContext.Provider>)
    expect(screen.queryByLabelText('meta de ahorro')).not.toBeInTheDocument()
    rerender(<ReadOnlyContext.Provider value><AhorroPanel s={summary({ metaAhorro: 0 })} onGoalChange={vi.fn()} /></ReadOnlyContext.Provider>)
    expect(screen.queryByLabelText('meta de ahorro')).not.toBeInTheDocument()
  })

  it('keeps the fixed Ahorro locked until the padlock is confirmed, then saves a change', async () => {
    const onSavings = vi.fn().mockResolvedValue(undefined)
    render(<AhorroPanel s={summary({ ahorroFijo: 500_000 })} onSavingsChange={onSavings} />)
    expect(screen.queryByLabelText('ahorro fijo')).not.toBeInTheDocument()
    expect(screen.getByText('Ahorro fijo').nextElementSibling).toHaveTextContent(money(500_000))
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear ahorro fijo' }))
    expect(screen.getByText(/cambiarlo cambia el saldo/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear' }))
    const input = screen.getByLabelText('ahorro fijo')
    expect(input).toHaveValue(moneyValue(500_000))
    await userEvent.clear(input)
    await userEvent.type(input, '750000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onSavings).toHaveBeenCalledWith(750_000)
  })

  it('still lets the fixed Ahorro be changed while there is no goal', async () => {
    const onSavings = vi.fn().mockResolvedValue(undefined)
    render(<AhorroPanel s={summary({ metaAhorro: 0, porcentajeMeta: 0, ahorroFijo: 0, ahorroPlaneado: 0 })} onSavingsChange={onSavings} />)
    await userEvent.type(screen.getByLabelText('ahorro fijo'), '200000')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onSavings).toHaveBeenCalledWith(200_000)
  })

  it('shows the fixed Ahorro as text when it cannot be changed', () => {
    render(<AhorroPanel s={summary({ ahorroFijo: 500_000 })} />)
    expect(screen.getByText('Ahorro fijo').nextElementSibling).toHaveTextContent(money(500_000))
    expect(screen.queryByRole('button', { name: /Desbloquear/ })).not.toBeInTheDocument()
  })

  it('colours the percent along a scale: dark green at the goal and above, then yellow, then red', () => {
    const colour = (porcentajeMeta: number) => {
      const { unmount } = render(<AhorroPanel s={summary({ porcentajeMeta })} />)
      const chip = screen.getByText(`${porcentajeMeta}% de la meta`).style.backgroundColor
      const bar = (screen.getByRole('progressbar').firstElementChild as HTMLElement).style.backgroundColor
      unmount()
      expect(bar).toBe(chip)
      return chip
    }
    const [full, over, high, mid, low, red, belowRed] = [100, 150, 85, 60, 40, 30, 10].map(colour)
    expect(over).toBe(full)
    expect(belowRed).toBe(red)
    expect(new Set([full, high, mid, low, red]).size).toBe(5)
  })

  it('shows the Ahorro actually set aside, and says it went down when the saldo ran out', () => {
    render(<AhorroPanel s={summary({ ahorroPlaneado: 500_000, ahorroFijo: 300_000, saldoMes: 0, ahorroPosible: 300_000 })} />)
    expect(screen.getByText('Ahorro fijo').nextElementSibling).toHaveTextContent(money(300_000))
    expect(screen.getByText(`El ahorro fijo bajó de ${money(500_000)} a ${money(300_000)} para cubrir los gastos.`)).toBeInTheDocument()
  })

  it('does not say it went down when the planned Ahorro is covered', () => {
    render(<AhorroPanel s={summary()} />)
    expect(screen.queryByText(/El ahorro fijo bajó/)).not.toBeInTheDocument()
  })

  it('edits the planned fixed Ahorro, not the lowered one, and says so when there is no goal either', async () => {
    const onSavings = vi.fn().mockResolvedValue(undefined)
    const lowered = { ahorroPlaneado: 500_000, ahorroFijo: 300_000, saldoMes: 0 }
    const { unmount } = render(<AhorroPanel s={summary(lowered)} onSavingsChange={onSavings} />)
    expect(screen.getByText('Ahorro fijo').nextElementSibling).toHaveTextContent(money(300_000))
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear ahorro fijo' }))
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear' }))
    expect(screen.getByLabelText('ahorro fijo')).toHaveValue(moneyValue(500_000))
    unmount()
    render(<AhorroPanel s={summary({ ...lowered, metaAhorro: 0, porcentajeMeta: 0 })} />)
    expect(screen.getByText(/El ahorro fijo bajó de/)).toBeInTheDocument()
  })

  it('tells the ceiling of the fixed Ahorro when asking to unlock it', async () => {
    render(<AhorroPanel s={summary({ ahorroMaximo: 3_000_000 })} onSavingsChange={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Desbloquear ahorro fijo' }))
    expect(screen.getByText(new RegExp(`No puede superar ${money(3_000_000).replace('$', '\\$')}`))).toBeInTheDocument()
  })
})
