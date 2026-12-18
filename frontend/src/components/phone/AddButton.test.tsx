import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AddButton } from './AddButton'

describe('AddButton', () => {
  it('shows the short name and is announced with the long one', async () => {
    const onClick = vi.fn()
    render(<AddButton label="Agregar deuda" short="Deuda" onClick={onClick} />)
    const button = screen.getByRole('button', { name: 'Agregar deuda' })
    expect(button).toHaveTextContent('+ Deuda')
    await userEvent.click(button)
    expect(onClick).toHaveBeenCalled()
  })
})
