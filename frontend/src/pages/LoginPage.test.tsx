import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import LoginPage from './LoginPage'

vi.mock('../auth', () => ({ useAuth: vi.fn() }))

const login = vi.fn<(u: string, p: string) => Promise<void>>()

const setup = (notice = '') => {
  vi.mocked(useAuth).mockReturnValue({ status: 'anonymous', user: null, notice, login, logout: vi.fn(), changePassword: vi.fn(), retry: vi.fn() })
  return render(<LoginPage />)
}

const fill = async (user: string, password: string) => {
  await userEvent.type(screen.getByLabelText('Usuario'), user)
  await userEvent.type(screen.getByLabelText('Contraseña'), password)
}
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

beforeEach(() => {
  vi.clearAllMocks()
  login.mockResolvedValue(undefined)
})

describe('LoginPage', () => {
  it('asks for a username and a hidden password', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByLabelText('Usuario')).toHaveAttribute('autocomplete', 'username')
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('type', 'password')
    expect(screen.getByLabelText('Contraseña')).toHaveAttribute('autocomplete', 'current-password')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('signs in with the trimmed username and the password exactly as typed', async () => {
    setup()
    await fill('  ana ', ' a long password ')
    await submit()
    expect(login).toHaveBeenCalledExactlyOnceWith('ana', ' a long password ')
  })

  it.each([
    [401, 'Usuario o contraseña incorrectos'],
    [429, 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.'],
    [503, 'El servidor está ocupado. Inténtalo de nuevo en unos segundos.'],
    [500, 'No se pudo iniciar sesión. Inténtalo de nuevo.'],
  ])('explains a %i answer', async (status, text) => {
    login.mockRejectedValue(new ApiError('lo que diga el servidor', status))
    setup()
    await fill('ana', 'x')
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
  })

  it('clears the password and puts the cursor back on it after a failed attempt', async () => {
    login.mockRejectedValue(new ApiError('x', 401))
    setup()
    await fill('ana', 'wrong-password')
    await submit()
    await screen.findByRole('alert')
    expect(screen.getByLabelText('Contraseña')).toHaveValue('')
    expect(screen.getByLabelText('Contraseña')).toHaveFocus()
    expect(screen.getByLabelText('Usuario')).toHaveValue('ana')
  })

  it('says the same thing for an unknown user as for a wrong password', async () => {
    login.mockRejectedValue(new ApiError('usuario o contraseña incorrectos', 401))
    setup()
    await fill('nadie', 'x')
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos')
    expect(screen.getByLabelText('Usuario')).toHaveValue('nadie')
  })

  it('explains an unexpected failure such as no connection', async () => {
    login.mockRejectedValue(new TypeError('Failed to fetch'))
    setup()
    await fill('ana', 'x')
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo iniciar sesión. Inténtalo de nuevo.')
  })

  it('clears the error when trying again', async () => {
    login.mockRejectedValueOnce(new ApiError('x', 401))
    setup()
    await fill('ana', 'x')
    await submit()
    await screen.findByRole('alert')
    await userEvent.type(screen.getByLabelText('Contraseña'), 'second-try') // the failed guess was cleared
    await submit()
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(login).toHaveBeenLastCalledWith('ana', 'second-try')
  })

  it('disables the button while the request runs, so it cannot be sent twice', async () => {
    let finish!: () => void
    login.mockReturnValue(new Promise<void>((resolve) => { finish = resolve }))
    setup()
    await fill('ana', 'x')
    await submit()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled()
    finish()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Entrar' })).toBeEnabled())
    expect(login).toHaveBeenCalledTimes(1)
  })

  it('shows why the user is back here when their session expired', () => {
    setup('Tu sesión expiró. Inicia sesión de nuevo.')
    expect(screen.getByRole('alert')).toHaveTextContent('Tu sesión expiró')
  })

  it('shows the failure instead of the notice once a new attempt fails', async () => {
    login.mockRejectedValue(new ApiError('x', 401))
    setup('Tu sesión expiró. Inicia sesión de nuevo.')
    await fill('ana', 'x')
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })
})
