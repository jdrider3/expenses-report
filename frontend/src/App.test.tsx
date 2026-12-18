import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { api, ApiError, type SessionEvent } from './api'
import { account } from './test/fixtures'

const session = vi.hoisted(() => ({ emit: null as null | ((e: SessionEvent) => void) }))

vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  api: { me: vi.fn(), login: vi.fn(), logout: vi.fn(), changePassword: vi.fn(), authConfig: vi.fn(), listUsers: vi.fn(), listBoards: vi.fn(), onBoardDenied: vi.fn(() => () => {}), onSessionEvent: vi.fn(), notificationCount: vi.fn().mockResolvedValue({ unread: 0 }) },
}))
// The pages have their own tests; here they only show which one the router picked.
vi.mock('./pages/DebtsPage', () => ({ default: () => <p>pantalla de deudas</p> }))
vi.mock('./pages/DebtPage', () => ({ default: () => <p>pantalla de una deuda</p> }))
vi.mock('./pages/MonthsPage', () => ({ default: () => <p>pantalla de meses</p> }))
vi.mock('./pages/MonthPage', () => ({ default: () => <p>pantalla de un mes</p> }))
vi.mock('./pages/TemplatesPage', () => ({ default: () => <p>pantalla de plantillas</p> }))
vi.mock('./pages/UsersPage', () => ({ default: () => <p>pantalla de usuarios</p> }))

const signedOut = () => vi.mocked(api.me).mockRejectedValue(new ApiError('inicia sesión', 401))
const signedInAs = (u = account()) => vi.mocked(api.me).mockResolvedValue(u)
const admin = (over = {}) => account({ id: 1, username: 'root', role: 'admin', email: undefined, ...over })

const renderApp = (path = '/') => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)

const signIn = async (user = 'ana', password = 'a-long-password') => {
  await userEvent.type(await screen.findByLabelText('Usuario'), user)
  await userEvent.type(screen.getByLabelText('Contraseña'), password)
  await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  session.emit = null
  vi.mocked(api.onSessionEvent).mockImplementation((listener) => {
    session.emit = listener
    return () => { session.emit = null }
  })
  vi.mocked(api.authConfig).mockResolvedValue({ password: true, google: false, microsoft: false, signup: 'off' })
  vi.mocked(api.logout).mockResolvedValue(undefined)
  vi.mocked(api.listBoards).mockResolvedValue([{ id: 1, name: 'Personal', icon: 'personal', access: 'owner' }])
})

describe('App: signing in', () => {
  it('says it is loading until it knows whether there is a session', async () => {
    vi.mocked(api.me).mockReturnValue(new Promise(() => {}))
    renderApp()
    expect(await screen.findByText('Cargando…')).toBeInTheDocument()
    expect(screen.queryByLabelText('Usuario')).not.toBeInTheDocument()
  })

  it('asks visitors without a session to sign in, whatever page they asked for', async () => {
    signedOut()
    renderApp('/plantillas')
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.queryByText('pantalla de plantillas')).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument() // no "session expired" for someone who never signed in
  })

  it('shows the page they asked for once they have signed in', async () => {
    signedOut()
    vi.mocked(api.login).mockResolvedValue(account())
    renderApp('/plantillas')
    await signIn()
    expect(api.login).toHaveBeenCalledWith('ana', 'a-long-password')
    expect(await screen.findByText('pantalla de plantillas')).toBeInTheDocument()
    expect(screen.queryByLabelText('Usuario')).not.toBeInTheDocument()
  })

  it('keeps showing the form, with the reason, when the credentials are wrong', async () => {
    signedOut()
    vi.mocked(api.login).mockRejectedValue(new ApiError('usuario o contraseña incorrectos', 401))
    renderApp()
    await signIn('ana', 'wrong-password')
    expect(await screen.findByRole('alert')).toHaveTextContent('Usuario o contraseña incorrectos')
    expect(screen.getByLabelText('Usuario')).toBeInTheDocument()
  })
})

describe('App: what each role sees', () => {
  it('gives a regular user months and plantillas', async () => {
    signedInAs()
    renderApp('/')
    expect(await screen.findByText('pantalla de meses')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Meses' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Plan Mensual' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Usuarios' })).not.toBeInTheDocument()
  })

  it.each([
    ['/meses/3', 'pantalla de meses'],
    ['/plantillas', 'pantalla de plantillas'],
    ['/deudas', 'pantalla de deudas'],
    ['/deudas/4', 'pantalla de deudas'], // an old bookmark: the debt id is not carried into a board
    ['/tableros/1/meses/3', 'pantalla de un mes'],
    ['/tableros/1/plantillas', 'pantalla de plantillas'],
    ['/tableros/1/deudas/4', 'pantalla de una deuda'],
    ['/tableros/1/otra', 'pantalla de meses'],
    ['/usuarios', 'pantalla de meses'], // the admin area does not exist for a regular user
    ['/cualquier-cosa', 'pantalla de meses'],
  ])('sends a regular user at %s to the right screen', async (path, text) => {
    signedInAs()
    renderApp(path)
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.queryByText('pantalla de usuarios')).not.toBeInTheDocument()
  })

  it('gives the admin only Usuarios', async () => {
    signedInAs(admin())
    renderApp('/')
    expect(await screen.findByText('pantalla de usuarios')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Usuarios' })).toHaveAttribute('href', '/usuarios')
    expect(screen.queryByRole('link', { name: 'Meses' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Plan Mensual' })).not.toBeInTheDocument()
  })

  it.each(['/plantillas', '/meses/3', '/'])('keeps the admin away from the financial page %s', async (path) => {
    signedInAs(admin())
    renderApp(path)
    expect(await screen.findByText('pantalla de usuarios')).toBeInTheDocument()
    for (const hidden of ['pantalla de meses', 'pantalla de un mes', 'pantalla de plantillas']) {
      expect(screen.queryByText(hidden)).not.toBeInTheDocument()
    }
  })
})

describe('App: password that must be changed', () => {
  it('shows only the change form, with no navigation and no pages', async () => {
    signedInAs(account({ mustChangePassword: true }))
    renderApp('/plantillas')
    expect(await screen.findByRole('heading', { name: 'Cambia tu contraseña' })).toBeInTheDocument()
    expect(screen.queryByText('pantalla de plantillas')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Meses' })).not.toBeInTheDocument()
  })

  it('lets the admin through only after changing it too', async () => {
    signedInAs(admin({ mustChangePassword: true }))
    vi.mocked(api.changePassword).mockResolvedValue(admin())
    renderApp()
    await userEvent.type(await screen.findByLabelText('Contraseña actual'), 'temporary-pass-1')
    await userEvent.type(screen.getByLabelText('Contraseña nueva'), 'a-brand-new-password')
    await userEvent.type(screen.getByLabelText('Repite la contraseña nueva'), 'a-brand-new-password')
    await userEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))
    expect(api.changePassword).toHaveBeenCalledWith('temporary-pass-1', 'a-brand-new-password')
    expect(await screen.findByText('pantalla de usuarios')).toBeInTheDocument()
  })

  it('moves a signed-in user to the change form when the server says so mid-use', async () => {
    signedInAs()
    renderApp()
    expect(await screen.findByText('pantalla de meses')).toBeInTheDocument()
    signedInAs(account({ mustChangePassword: true }))
    act(() => session.emit?.('must-change-password'))
    expect(await screen.findByRole('heading', { name: 'Cambia tu contraseña' })).toBeInTheDocument()
  })
})

describe('App: leaving', () => {
  it('returns to the sign-in form, with a notice, when the session ends mid-use', async () => {
    signedInAs()
    renderApp()
    expect(await screen.findByText('pantalla de meses')).toBeInTheDocument()
    act(() => session.emit?.('unauthorized'))
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Tu sesión expiró')
    expect(screen.queryByText('pantalla de meses')).not.toBeInTheDocument()
  })

  it('signs out from the bar and shows the form without a notice', async () => {
    signedInAs()
    renderApp()
    // The header is drawn again once the board is open, so wait for the page before using it.
    expect(await screen.findByText('pantalla de meses')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(api.logout).toHaveBeenCalled()
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('still signs out locally when the server cannot be reached', async () => {
    signedInAs()
    vi.mocked(api.logout).mockRejectedValue(new Error('network'))
    renderApp()
    // The header is drawn again once the board is open, so wait for the page before using it.
    expect(await screen.findByText('pantalla de meses')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument())
  })
})

describe('App: when the server cannot answer', () => {
  it.each([
    ['a server error', new ApiError('error interno', 500)],
    ['no connection', new TypeError('Failed to fetch')],
  ])('does not pretend the session is gone on %s, and offers to retry', async (_name, failure) => {
    vi.mocked(api.me).mockRejectedValueOnce(failure)
    renderApp()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor')
    expect(screen.queryByLabelText('Usuario')).not.toBeInTheDocument()

    signedInAs()
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('pantalla de meses')).toBeInTheDocument()
    expect(api.me).toHaveBeenCalledTimes(2)
  })

  it('goes to the sign-in form, saying why, when the account cannot be re-read after a forced-change event', async () => {
    signedInAs()
    renderApp()
    expect(await screen.findByText('pantalla de meses')).toBeInTheDocument()
    vi.mocked(api.me).mockRejectedValue(new TypeError('Failed to fetch'))
    act(() => session.emit?.('must-change-password'))
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo verificar tu sesión')
    expect(screen.queryByText('pantalla de meses')).not.toBeInTheDocument()
  })
})
