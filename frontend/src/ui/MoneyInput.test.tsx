import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { moneyValue } from '../test/format'
import { MoneyInput } from './MoneyInput'

function Controlled({ initial = 0, onChange }: { initial?: number; onChange?: (v: number) => void }) {
  const [value, setValue] = useState(initial)
  return (
    <MoneyInput
      aria-label="Monto"
      placeholder="Monto"
      value={value}
      onChange={(v) => { setValue(v); onChange?.(v) }}
    />
  )
}

describe('MoneyInput', () => {
  it('shows Colombian formatting while idle', () => {
    render(<Controlled initial={3_573_400} />)
    expect(screen.getByRole('textbox', { name: 'Monto' })).toHaveValue(moneyValue(3_573_400))
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toContain('3.573.400')
  })

  it('shows zero as a formatted amount', () => {
    render(<Controlled initial={0} />)
    expect(screen.getByRole('textbox')).toHaveValue(moneyValue(0))
  })

  it('switches to raw digits on focus and back to formatting on blur', async () => {
    render(<Controlled initial={1_250_000} />)
    const input = screen.getByRole('textbox')
    await userEvent.click(input)
    expect(input).toHaveValue('1250000')
    await userEvent.tab()
    expect(input).toHaveValue(moneyValue(1_250_000))
  })

  it('reports whole-number values as the user types', async () => {
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    const input = screen.getByRole('textbox')
    await userEvent.click(input)
    await userEvent.keyboard('720000')
    expect(onChange).toHaveBeenLastCalledWith(720_000)
    await userEvent.tab()
    expect(input).toHaveValue(moneyValue(720_000))
  })

  it('ignores anything that is not a digit', () => {
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    const input = screen.getByRole('textbox')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '$ 1.5a0,9' } })
    expect(onChange).toHaveBeenLastCalledWith(1509)
  })

  it('treats an emptied field as zero', () => {
    const onChange = vi.fn()
    render(<Controlled initial={500} onChange={onChange} />)
    const input = screen.getByRole('textbox')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(0)
  })

  it('asks for a numeric keyboard on mobile', () => {
    render(<Controlled />)
    expect(screen.getByRole('textbox')).toHaveAttribute('inputmode', 'numeric')
  })

  it('passes the placeholder and className through', () => {
    render(<MoneyInput aria-label="Monto" placeholder="Monto" className="x-class" value={0} onChange={() => {}} />)
    expect(screen.getByPlaceholderText('Monto')).toHaveClass('x-class')
  })
})
