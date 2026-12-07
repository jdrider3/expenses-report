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

const renderAt = (path: string, user: User = account()) => {
  vi.mocked(useAuth).mockReturnValue({ status: 'authenticated', user, notice: '', login: vi.fn(), logout, changePassword: vi.fn(), retry: vi.fn() })
  return render(<MemoryRouter initialEntries={[path]}><AppBar /></MemoryRouter>)
}

beforeEach(() => {
  vi.clearAllMocks()
  logout.mockResolvedValue(undefined)
})

describe('AppBar', () => {
  it('shows the app name and both links', () => {
    renderAt('/')
    expect(screen.getByRole('img', { name: 'Mis Finanzas App' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Meses' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Gastos e ingresos recurrentes' })).toHaveAttribute('href', '/plantillas')
  })

  it('links to Deudas', () => {
    renderAt('/deudas')
    expect(screen.getByRole('link', { name: 'Deudas' })).toHaveAttribute('aria-current', 'page')
  })

  it('marks Meses as the current page on the home route', () => {
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Meses' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Gastos e ingresos recurrentes' })).not.toHaveAttribute('aria-current')
  })

  it('marks the recurring-items link as current on /plantillas', () => {
    renderAt('/plantillas')
    expect(screen.getByRole('link', { name: 'Gastos e ingresos recurrentes' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Meses' })).not.toHaveAttribute('aria-current')
  })

  it('keeps Meses inactive on a month page', () => {
    renderAt('/meses/3')
    expect(screen.getByRole('link', { name: 'Meses' })).not.toHaveAttribute('aria-current')
  })

  it('shows who is signed in and lets them sign out', async () => {
    renderAt('/')
    expect(screen.getByText('ana')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(logout).toHaveBeenCalledTimes(1)
  })

  it('gives the admin a single link, to Usuarios', () => {
    renderAt('/usuarios', account({ id: 1, username: 'root', role: 'admin', email: undefined }))
    expect(screen.getByRole('link', { name: 'Usuarios' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(screen.getByText('root')).toBeInTheDocument()
  })
})
