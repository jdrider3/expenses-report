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
    render(<MoneyInput aria-label="Monto" value={0} onChange={() => {}} />)
    expect(screen.getByRole('textbox')).toHaveValue(moneyValue(0))
  })

  it('switches to dotted digits on focus and back to the currency format on blur', async () => {
    render(<Controlled initial={1_250_000} />)
    const input = screen.getByRole('textbox')
    await userEvent.click(input)
    expect(input).toHaveValue('1.250.000')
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

  it('groups thousands with dots while typing', async () => {
    render(<Controlled />)
    const input = screen.getByRole('textbox')
    await userEvent.click(input)
    await userEvent.keyboard('1')
    expect(input).toHaveValue('1')
    await userEvent.keyboard('2345')
    expect(input).toHaveValue('12.345')
    await userEvent.keyboard('678')
    expect(input).toHaveValue('12.345.678')
    await userEvent.keyboard('{Backspace}{Backspace}{Backspace}{Backspace}')
    expect(input).toHaveValue('1.234')
  })

  it('keeps the caret after the same digit when editing in the middle', async () => {
    render(<Controlled initial={1_250_000} />)
    const input = screen.getByRole('textbox') as HTMLInputElement
    await userEvent.click(input)
    input.setSelectionRange(1, 1) // after the "1"
    await userEvent.keyboard('9')
    expect(input).toHaveValue('19.250.000')
    expect(input.selectionStart).toBe(2)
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

  it('shows a zero as empty while focused, so there is nothing to delete before typing', async () => {
    function Plain() {
      const [v, setV] = useState(0)
      return <MoneyInput aria-label="Monto" value={v} onChange={setV} />
    }
    render(<Plain />)
    const input = screen.getByRole('textbox')
    expect(input).toHaveValue(moneyValue(0))
    await userEvent.click(input)
    expect(input).toHaveValue('')
    await userEvent.keyboard('5')
    expect(input).toHaveValue('5')
  })

  it('shows the placeholder instead of a zero when idle', () => {
    render(<MoneyInput aria-label="Monto" placeholder="$ 0" value={0} onChange={() => {}} />)
    expect(screen.getByPlaceholderText('$ 0')).toHaveValue('')
  })
})
