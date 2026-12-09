import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { moneyValue } from '../test/format'
import { AmountEditor } from './AmountEditor'

describe('AmountEditor', () => {
  it('shows the saved amount and offers to save only when it changes', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    render(<AmountEditor label="Meta" value={1_000} onSave={onSave} />)
    const input = screen.getByLabelText('Meta')
    expect(input).toHaveValue(moneyValue(1_000))
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
    await userEvent.clear(input)
    await userEvent.type(input, '2500')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(onSave).toHaveBeenCalledWith(2_500)
  })

  it('stops offering to save when the amount goes back to the saved one', async () => {
    render(<AmountEditor label="Meta" value={1_000} onSave={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Meta'), '0')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Meta'))
    await userEvent.type(screen.getByLabelText('Meta'), '1000')
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
  })
})
