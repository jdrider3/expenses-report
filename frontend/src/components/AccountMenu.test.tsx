import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AccountMenu } from './AccountMenu'

const logout = vi.fn()
vi.mock('../auth', () => ({ useAuth: () => ({ user: { username: 'ana' }, logout }) }))

describe('AccountMenu', () => {
  it('shows who is signed in and the way out behind the initial', async () => {
    render(<AccountMenu />)
    const button = screen.getByRole('button', { name: 'Cuenta' })
    expect(button).toHaveTextContent('a')
    expect(screen.queryByText('ana')).not.toBeInTheDocument()
    await userEvent.click(button)
    expect(screen.getByText('ana')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(logout).toHaveBeenCalled()
  })
})
