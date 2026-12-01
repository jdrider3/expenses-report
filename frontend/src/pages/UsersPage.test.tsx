import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { account } from '../test/fixtures'
import UsersPage from './UsersPage'

vi.mock('../api', () => ({ api: { listUsers: vi.fn() } }))

beforeEach(() => vi.clearAllMocks())

describe('UsersPage', () => {
  it('lists every account with its role and state', async () => {
    vi.mocked(api.listUsers).mockResolvedValue([
      account({ id: 1, username: 'root', role: 'admin', email: undefined }),
      account({ id: 2, username: 'ana', email: 'ana@example.com' }),
      account({ id: 3, username: 'bea', email: 'bea@example.com', active: false }),
      account({ id: 4, username: 'cris', email: 'cris@example.com', mustChangePassword: true }),
    ])
    render(<UsersPage />)

    const row = async (name: string) => within((await screen.findByText(name)).closest('tr') as HTMLElement)
    const root = await row('root')
    expect(root.getByText('Administrador')).toBeInTheDocument()
    expect(root.getByText('—')).toBeInTheDocument() // the admin has no email
    expect((await row('ana')).getByText('ana@example.com')).toBeInTheDocument()
    expect((await row('ana')).getByText('Usuario')).toBeInTheDocument()
    expect((await row('bea')).getByText('Inactivo')).toBeInTheDocument()
    expect((await row('cris')).getByText(/debe cambiar la contraseña/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Usuarios' })).toBeInTheDocument()
  })

  it('says it is loading while the list is on its way', () => {
    vi.mocked(api.listUsers).mockReturnValue(new Promise(() => {}))
    render(<UsersPage />)
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
  })

  it('shows a readable error even when the failure is not an Error object', async () => {
    vi.mocked(api.listUsers).mockRejectedValue('sin conexión')
    render(<UsersPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('sin conexión')
  })

  it('shows the error when the list cannot be read', async () => {
    vi.mocked(api.listUsers).mockRejectedValue(new Error('no tienes acceso a esto'))
    render(<UsersPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('no tienes acceso a esto')
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument()
  })
})
