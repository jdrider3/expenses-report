import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { moneyValue } from '../../test/format'
import { MoneyField } from './MoneyField'

describe('MoneyField', () => {
  it('has a visible label tied to the amount', () => {
    render(<MoneyField value={5_000} onChange={vi.fn()} />)
    const input = screen.getByLabelText('Monto')
    expect(screen.getByText('Monto')).toHaveAttribute('for', input.id)
    expect((input as HTMLInputElement).value).toBe(moneyValue(5_000))
  })
})
