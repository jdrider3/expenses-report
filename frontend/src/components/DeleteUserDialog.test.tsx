import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DeleteUserDialog } from './DeleteUserDialog'

describe('DeleteUserDialog', () => {
  it('warns that shared boards disappear for the other people too', () => {
    render(<DeleteUserDialog username="ana" onConfirm={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByText(/también desaparecerán para las personas con quienes los comparte/)).toBeInTheDocument()
  })
})
