import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DaySlider } from './DaySlider'

describe('DaySlider', () => {
  it('is a 1 to 31 slider that shows the chosen day', () => {
    render(<DaySlider aria-label="Día" caption="Día del mes" value={7} onChange={() => {}} />)
    const slider = screen.getByLabelText('Día')
    expect(slider).toHaveAttribute('type', 'range')
    expect(slider).toHaveAttribute('min', '1')
    expect(slider).toHaveAttribute('max', '31')
    expect(slider).toHaveValue('7')
    expect(screen.getByText('Día del mes:')).toBeInTheDocument()
    expect(screen.getByText('31')).toBeInTheDocument()
  })

  it('reports the day as a number', () => {
    const onChange = vi.fn()
    render(<DaySlider aria-label="Día" caption="Día" value={1} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Día'), { target: { value: '28' } })
    expect(onChange).toHaveBeenCalledWith(28)
  })

  it('can be locked', () => {
    render(<DaySlider aria-label="Día" compact locked value={15} onChange={() => {}} />)
    expect(screen.getByLabelText('Día')).toBeDisabled()
    expect(screen.getByText('15')).toBeInTheDocument()
  })

  it('has a compact form for table cells', () => {
    const onChange = vi.fn()
    render(<DaySlider aria-label="Día" compact value={15} onChange={onChange} />)
    expect(screen.getByText('15')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Día'), { target: { value: '2' } })
    expect(onChange).toHaveBeenCalledWith(2)
  })
})
