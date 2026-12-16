import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '../api'
import { useAuth } from '../auth'
import { account } from '../test/fixtures'
import AppBar from './AppBar'

vi.mock('../auth', () => ({ useAuth: vi.fn() }))

const logout = vi.fn<() => Promise<void>>()

const root = account({ id: 1, username: 'root', role: 'admin', email: undefined })

const renderAt = (path: string, user: User = root) => {
  vi.mocked(useAuth).mockReturnValue({ status: 'authenticated', user, notice: '', login: vi.fn(), logout, changePassword: vi.fn(), setTourDone: vi.fn(), retry: vi.fn() })
  return render(<MemoryRouter initialEntries={[path]}><AppBar /></MemoryRouter>)
}

beforeEach(() => {
  vi.clearAllMocks()
  logout.mockResolvedValue(undefined)
})

describe('AppBar', () => {
  it('shows the app name and a single link, to Usuarios', () => {
    renderAt('/usuarios')
    expect(screen.getByRole('img', { name: 'Mis Finanzas App' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Usuarios' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('shows who is signed in and lets them sign out', async () => {
    renderAt('/usuarios')
    expect(screen.getByText('root')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(logout).toHaveBeenCalledTimes(1)
  })
})
