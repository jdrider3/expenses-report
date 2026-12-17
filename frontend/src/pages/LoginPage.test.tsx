import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { api, ApiError } from '../api'
import { useAuth } from '../auth'
import LoginPage from './LoginPage'

vi.mock('../auth', () => ({ useAuth: vi.fn() }))
vi.mock('../api', async (original) => ({ ...(await original<typeof import('../api')>()), api: { authConfig: vi.fn() } }))

const login = vi.fn<(u: string, p: string) => Promise<void>>()

const setup = (notice = '', url = '/') => {
  vi.mocked(useAuth).mockReturnValue({ status: 'anonymous', user: null, notice, login, logout: vi.fn(), changePassword: vi.fn(), setTourDone: vi.fn(), retry: vi.fn() })
  return render(<MemoryRouter initialEntries={[url]}><LoginPage /></MemoryRouter>)
}

const fill = async (user: string, password: string) => {
  await userEvent.type(await screen.findByLabelText('Usuario'), user)
  await userEvent.type(screen.getByLabelText('Contraseña'), password)
}
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Entrar' }))

beforeEach(() => {
  vi.clearAllMocks()
  login.mockResolvedValue(undefined)
  vi.mocked(api.authConfig).mockResolvedValue({ password: true, google: false, microsoft: false, signup: 'off' })
})

describe('LoginPage', () => {
  it('asks for a username and a hidden password', async () => {
    setup()
    expect(screen.getByRole('img', { name: 'Mis Finanzas App' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(await screen.findByLabelText('Usuario')).toHaveAttribute('autocomplete', 'username')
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

describe('LoginPage: Google', () => {
  const withGoogle = (signup: 'off' | 'open' | 'full' = 'off') =>
    vi.mocked(api.authConfig).mockResolvedValue({ password: true, google: true, microsoft: false, signup })

  it('offers only Google, as a plain link to the server, with the password form out of the way', async () => {
    withGoogle()
    setup()
    expect(await screen.findByRole('link', { name: 'Iniciar sesión con Google' })).toHaveAttribute('href', '/api/auth/google/start')
    expect(screen.getByText('Solo para cuentas autorizadas.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Usuario')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Entrar' })).not.toBeInTheDocument()
  })

  it('lets the administrator open the password form and sign in', async () => {
    withGoogle()
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'Acceso de administrador' }))
    await fill('root', 'a long password')
    await submit()
    expect(login).toHaveBeenCalledExactlyOnceWith('root', 'a long password')
    expect(screen.queryByRole('button', { name: 'Acceso de administrador' })).not.toBeInTheDocument()
  })

  it.each([
    ['open', /Si no tienes cuenta, se crea al entrar/],
    ['full', /Ya no quedan cupos: solo entran las cuentas existentes/],
  ] as const)('says what signing in does while signup is %s', async (signup, note) => {
    withGoogle(signup)
    setup()
    expect(await screen.findByText(note)).toBeInTheDocument()
  })

  it('shows only the password form when Google is off', async () => {
    setup()
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Iniciar sesión con Google' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Acceso de administrador' })).not.toBeInTheDocument()
  })

  it('still offers the password form when the options cannot be read', async () => {
    vi.mocked(api.authConfig).mockRejectedValue(new TypeError('Failed to fetch'))
    setup()
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeEnabled()
    expect(screen.queryByRole('link', { name: 'Iniciar sesión con Google' })).not.toBeInTheDocument()
  })

  it('explains, without saying why, when coming back from a Google sign-in that was refused', async () => {
    withGoogle()
    setup('', '/?google=failed')
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo iniciar sesión con Google. Inténtalo de nuevo.')
    expect(await screen.findByRole('link', { name: 'Iniciar sesión con Google' })).toBeInTheDocument()
  })

  it('explains coming back from Google when there was no room', async () => {
    withGoogle('full')
    setup('', '/?google=full')
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya no quedan cupos para cuentas nuevas.')
  })

  it('shows no message for other query strings', async () => {
    setup('', '/?google=ok&x=1')
    await waitFor(() => expect(api.authConfig).toHaveBeenCalled())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows the password failure instead of the Google one after a new attempt', async () => {
    login.mockRejectedValue(new ApiError('x', 401))
    setup('', '/?google=failed')
    await fill('ana', 'x')
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })
})

describe('LoginPage: Microsoft', () => {
  const offering = (google: boolean, signup: 'off' | 'open' = 'off') =>
    vi.mocked(api.authConfig).mockResolvedValue({ password: true, google, microsoft: true, signup })

  it('offers both providers, with the password form out of the way', async () => {
    offering(true, 'open')
    setup()
    expect(await screen.findByRole('link', { name: 'Iniciar sesión con Microsoft' })).toHaveAttribute('href', '/api/auth/microsoft/start')
    expect(screen.getByRole('link', { name: 'Iniciar sesión con Google' })).toBeInTheDocument()
    expect(screen.getByText(/correos de Outlook, Hotmail y Live.*¿No tienes Gmail\?/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Usuario')).not.toBeInTheDocument()
  })

  it('works on its own, without mentioning Google', async () => {
    offering(false, 'open')
    setup('', '/?microsoft=failed')
    expect(await screen.findByRole('link', { name: 'Iniciar sesión con Microsoft' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo iniciar sesión con Microsoft. Inténtalo de nuevo.')
    expect(screen.queryByText(/Google|Gmail/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Usuario')).not.toBeInTheDocument()
  })

  it('suggests Google after a refused Microsoft sign-in', async () => {
    offering(true)
    setup('', '/?microsoft=failed')
    expect(await screen.findByRole('alert')).toHaveTextContent('Inténtalo de nuevo o entra con Google.')
  })

  it('says there is no room when coming back from Microsoft', async () => {
    offering(true)
    setup('', '/?microsoft=full')
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya no quedan cupos para cuentas nuevas.')
  })
})
