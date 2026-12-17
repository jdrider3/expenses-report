import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '../api'
import { useAuth } from '../auth'
import { account } from '../test/fixtures'
import UsersPage from './UsersPage'

vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  api: { listUsers: vi.fn(), createUser: vi.fn(), updateUser: vi.fn(), resetUserPassword: vi.fn(), deleteUser: vi.fn(), listAudit: vi.fn(), authConfig: vi.fn() },
}))
vi.mock('../auth', () => ({ useAuth: vi.fn() }))

const root = account({ id: 1, username: 'root', role: 'admin', email: undefined })
const ana = account({ id: 2, username: 'ana', email: 'ana@example.com' })
const bea = account({ id: 3, username: 'bea', email: 'bea@example.com', active: false })
const cris = account({ id: 4, username: 'cris', email: 'cris@example.com', mustChangePassword: true })
const dani = account({ id: 5, username: 'dani', email: 'dani@example.com', hasPassword: false })

const row = async (name: string) => within((await screen.findByText(name, { selector: 'td' })).closest('tr') as HTMLElement)
const dialog = (name: string | RegExp) => within(screen.getByRole('dialog', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(useAuth).mockReturnValue({ status: 'authenticated', user: root, notice: '', login: vi.fn(), logout: vi.fn(), changePassword: vi.fn(), setTourDone: vi.fn(), retry: vi.fn() })
  vi.mocked(api.listUsers).mockResolvedValue([root, ana, bea, cris, dani])
  vi.mocked(api.listAudit).mockResolvedValue([])
  vi.mocked(api.authConfig).mockResolvedValue({ password: true, google: false, microsoft: false, signup: 'off' })
  vi.mocked(api.createUser).mockResolvedValue({ user: account({ id: 6, username: 'eli' }), temporaryPassword: 'Xk4mP9qR7tWv2hJn5cBz' })
  vi.mocked(api.updateUser).mockResolvedValue(ana)
  vi.mocked(api.resetUserPassword).mockResolvedValue({ temporaryPassword: 'Nw8sD3fG6kLp4aYe7uMx' })
  vi.mocked(api.deleteUser).mockResolvedValue(undefined)
})

describe('UsersPage: the accounts', () => {
  it('lists every account with its role and state', async () => {
    render(<UsersPage />)
    expect((await row('root')).getByText('Administrador')).toBeInTheDocument()
    expect((await row('root')).getByText('—')).toBeInTheDocument() // the admin has no email
    expect((await row('ana')).getByText('ana@example.com')).toBeInTheDocument()
    expect((await row('ana')).getByText('Usuario')).toBeInTheDocument()
    expect((await row('bea')).getByText('Inactivo')).toBeInTheDocument()
    expect((await row('cris')).getByText(/debe cambiar la contraseña/)).toBeInTheDocument()
    expect((await row('dani')).getByText(/sin contraseña/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Usuarios' })).toBeInTheDocument()
  })

  it('says it is loading while the list is on its way', () => {
    vi.mocked(api.listUsers).mockReturnValue(new Promise(() => {}))
    render(<UsersPage />)
    // The activity log says it is loading too, so there are two.
    expect(screen.getAllByText('Cargando…').length).toBeGreaterThan(0)
    expect(screen.queryByRole('table', { name: /cuentas/i })).not.toBeInTheDocument()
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

  it('gives each other account its actions, and the admin own account none', async () => {
    render(<UsersPage />)
    const own = await row('root')
    expect(own.getByText('Tu cuenta')).toBeInTheDocument()
    expect(own.queryAllByRole('button')).toHaveLength(0)

    expect(screen.getByRole('button', { name: 'Editar ana' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desactivar ana' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restablecer contraseña de ana' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Eliminar ana' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reactivar bea' })).toBeInTheDocument() // an inactive account is reactivated, not deactivated
    expect(screen.queryByRole('button', { name: 'Desactivar bea' })).not.toBeInTheDocument()
  })

  it('does not offer a password reset for an account that signs in only with Google', async () => {
    render(<UsersPage />)
    await screen.findByRole('button', { name: 'Editar dani' })
    expect(screen.queryByRole('button', { name: 'Restablecer contraseña de dani' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desactivar dani' })).toBeInTheDocument() // the other actions stay
    expect(screen.getByRole('button', { name: 'Restablecer contraseña de ana' })).toBeInTheDocument()
  })
})

describe('UsersPage: with Google sign-in on', () => {
  const noEmail = account({ id: 7, username: 'sinmail', email: undefined })

  beforeEach(() => {
    vi.mocked(api.authConfig).mockResolvedValue({ password: true, google: true, microsoft: false, signup: 'off' })
    vi.mocked(api.listUsers).mockResolvedValue([root, ana, cris, noEmail])
  })

  it('offers no password to regular users and points out who cannot get in', async () => {
    render(<UsersPage />)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Restablecer contraseña de ana' })).not.toBeInTheDocument())
    expect((await row('cris')).queryByText(/debe cambiar la contraseña/)).not.toBeInTheDocument()
    expect((await row('sinmail')).getByText(/sin correo: no puede entrar/)).toBeInTheDocument()
    expect((await row('ana')).queryByText(/sin correo/)).not.toBeInTheDocument()
  })

  it('creates a regular user who signs in with Google, asking for the email', async () => {
    render(<UsersPage />)
    await row('ana')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar usuario' }))
    const form = dialog('Nuevo usuario')
    expect(form.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(form.getByLabelText('Correo')).toBeRequired()
    await userEvent.type(form.getByLabelText('Usuario'), 'eli')
    await userEvent.type(form.getByLabelText('Correo'), 'eli@example.com')
    await userEvent.click(form.getByRole('button', { name: 'Crear' }))
    expect(api.createUser).toHaveBeenCalledWith({ username: 'eli', email: 'eli@example.com', role: 'user', passwordless: true })
  })

  it('still gives a new administrator a password', async () => {
    render(<UsersPage />)
    await row('ana')
    await userEvent.click(screen.getByRole('button', { name: 'Agregar usuario' }))
    const form = dialog('Nuevo usuario')
    await userEvent.selectOptions(form.getByLabelText('Rol'), 'admin')
    expect(form.getByText(/contraseña temporal/)).toBeInTheDocument()
    await userEvent.type(form.getByLabelText('Usuario'), 'otro')
    await userEvent.click(form.getByRole('button', { name: 'Crear' }))
    expect(api.createUser).toHaveBeenCalledWith({ username: 'otro', email: '', role: 'admin', passwordless: false })
  })
})

describe('UsersPage: new account', () => {
  const open = async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Agregar usuario' }))
    return dialog('Nuevo usuario')
  }

  it('creates a user and shows the temporary password once', async () => {
    const d = await open()
    await userEvent.type(d.getByLabelText('Usuario'), 'eli')
    await userEvent.type(d.getByLabelText('Correo'), 'eli@example.com')
    await userEvent.click(d.getByRole('button', { name: 'Crear' }))

    expect(api.createUser).toHaveBeenCalledExactlyOnceWith({ username: 'eli', email: 'eli@example.com', role: 'user', passwordless: false })
    const shown = dialog('Contraseña temporal')
    expect(shown.getByText('Xk4mP9qR7tWv2hJn5cBz')).toBeInTheDocument()
    expect(shown.getByText(/solo se muestra esta vez/i)).toBeInTheDocument()
    expect(shown.getByText(/eli/)).toBeInTheDocument()
    expect(api.listUsers).toHaveBeenCalledTimes(2) // the list is read again

    await userEvent.click(shown.getByRole('button', { name: 'Listo' }))
    expect(screen.queryByText('Xk4mP9qR7tWv2hJn5cBz')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('creates a Google-only user without any password to hand out', async () => {
    vi.mocked(api.createUser).mockResolvedValue({ user: account({ id: 6, username: 'eli', hasPassword: false, mustChangePassword: false }) })
    const d = await open()
    const google = d.getByLabelText('Sin contraseña (entra con Google o Microsoft)')
    expect(google).toBeDisabled() // it needs an email to match the Google account
    await userEvent.type(d.getByLabelText('Usuario'), 'eli')
    await userEvent.type(d.getByLabelText('Correo'), 'eli@example.com')
    expect(google).toBeEnabled()
    await userEvent.click(google)
    await userEvent.click(d.getByRole('button', { name: 'Crear' }))

    expect(api.createUser).toHaveBeenCalledExactlyOnceWith({ username: 'eli', email: 'eli@example.com', role: 'user', passwordless: true })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByRole('dialog', { name: 'Contraseña temporal' })).not.toBeInTheDocument()
    expect(api.listUsers).toHaveBeenCalledTimes(2)
  })

  it('creates an administrator, who has no email and never signs in with Google', async () => {
    vi.mocked(api.createUser).mockResolvedValue({ user: account({ id: 6, username: 'adm2', role: 'admin', email: undefined }), temporaryPassword: 'Pw8sD3fG6kLp4aYe7uMx' })
    const d = await open()
    await userEvent.type(d.getByLabelText('Usuario'), 'adm2')
    await userEvent.type(d.getByLabelText('Correo'), 'typed-before-choosing@example.com')
    await userEvent.selectOptions(d.getByLabelText('Rol'), 'Administrador')
    expect(d.getByLabelText('Correo')).toBeDisabled()
    expect(d.getByLabelText('Correo')).toHaveValue('')
    expect(d.getByLabelText('Sin contraseña (entra con Google o Microsoft)')).toBeDisabled()
    await userEvent.click(d.getByRole('button', { name: 'Crear' }))
    expect(api.createUser).toHaveBeenCalledExactlyOnceWith({ username: 'adm2', email: '', role: 'admin', passwordless: false })
  })

  it('stays open with the reason when the server refuses, and can be tried again', async () => {
    vi.mocked(api.createUser).mockRejectedValueOnce(new ApiError('el usuario o el correo ya existe', 409))
    const d = await open()
    await userEvent.type(d.getByLabelText('Usuario'), 'ana')
    await userEvent.click(d.getByRole('button', { name: 'Crear' }))
    expect(await d.findByRole('alert')).toHaveTextContent('el usuario o el correo ya existe')
    expect(d.getByRole('button', { name: 'Crear' })).toBeEnabled()
    expect(screen.queryByRole('dialog', { name: 'Contraseña temporal' })).not.toBeInTheDocument()
  })

  it('disables Crear while the request runs', async () => {
    let finish!: () => void
    vi.mocked(api.createUser).mockReturnValue(new Promise((resolve) => { finish = () => resolve({ user: account({ id: 6 }), temporaryPassword: 'x' }) }))
    const d = await open()
    await userEvent.type(d.getByLabelText('Usuario'), 'eli')
    await userEvent.click(d.getByRole('button', { name: 'Crear' }))
    expect(d.getByRole('button', { name: 'Crear' })).toBeDisabled()
    finish()
    await screen.findByRole('dialog', { name: 'Contraseña temporal' })
  })

  it('closes without creating anything on Cancelar', async () => {
    const d = await open()
    await userEvent.click(d.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(api.createUser).not.toHaveBeenCalled()
  })
})

describe('UsersPage: temporary password dialog', () => {
  const create = async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Agregar usuario' }))
    await userEvent.type(dialog('Nuevo usuario').getByLabelText('Usuario'), 'eli')
    await userEvent.click(dialog('Nuevo usuario').getByRole('button', { name: 'Crear' }))
    return dialog('Contraseña temporal')
  }

  it('copies the password to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const d = await create()
    await userEvent.click(d.getByRole('button', { name: 'Copiar' }))
    expect(writeText).toHaveBeenCalledWith('Xk4mP9qR7tWv2hJn5cBz')
    expect(await d.findByText('Copiada')).toBeInTheDocument()
  })

  it('says so when the browser will not copy, so it can be copied by hand', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true })
    const d = await create()
    await userEvent.click(d.getByRole('button', { name: 'Copiar' }))
    expect(await d.findByText(/cópiala a mano/i)).toBeInTheDocument()
  })
})

describe('UsersPage: editing', () => {
  it('changes only what was changed', async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Editar ana' }))
    const d = dialog('Editar ana')
    expect(d.getByLabelText('Correo')).toHaveValue('ana@example.com')
    expect(d.getByLabelText('Rol')).toHaveValue('user')
    expect(d.getByRole('button', { name: 'Guardar' })).toBeDisabled() // nothing changed yet

    await userEvent.clear(d.getByLabelText('Correo'))
    await userEvent.type(d.getByLabelText('Correo'), 'ana.new@example.com')
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }))
    expect(api.updateUser).toHaveBeenCalledExactlyOnceWith(2, { email: 'ana.new@example.com' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(api.listUsers).toHaveBeenCalledTimes(2)
  })

  it('changes the role, and an administrator cannot keep an email', async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Editar ana' }))
    const d = dialog('Editar ana')
    await userEvent.selectOptions(d.getByLabelText('Rol'), 'Administrador')
    expect(d.getByLabelText('Correo')).toBeDisabled()
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }))
    expect(api.updateUser).toHaveBeenCalledExactlyOnceWith(2, { role: 'admin', email: '' })
  })

  it('shows the reason when the server refuses', async () => {
    vi.mocked(api.updateUser).mockRejectedValue(new ApiError('el correo ya está en uso', 409))
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Editar ana' }))
    const d = dialog('Editar ana')
    await userEvent.clear(d.getByLabelText('Correo'))
    await userEvent.type(d.getByLabelText('Correo'), 'bea@example.com')
    await userEvent.click(d.getByRole('button', { name: 'Guardar' }))
    expect(await d.findByRole('alert')).toHaveTextContent('el correo ya está en uso')
    expect(screen.getByRole('dialog', { name: 'Editar ana' })).toBeInTheDocument()
  })
})

describe('UsersPage: deactivating and reactivating', () => {
  it('asks first, and says what deactivating means', async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar ana' }))
    const d = dialog('Desactivar usuario')
    expect(d.getByText(/ana/)).toBeInTheDocument()
    expect(d.getByText(/no podrá iniciar sesión/i)).toBeInTheDocument()
    await userEvent.click(d.getByRole('button', { name: 'Desactivar' }))
    expect(api.updateUser).toHaveBeenCalledExactlyOnceWith(2, { active: false })
    await waitFor(() => expect(api.listUsers).toHaveBeenCalledTimes(2))
  })

  it('does nothing when the question is cancelled', async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Desactivar ana' }))
    await userEvent.click(dialog('Desactivar usuario').getByRole('button', { name: 'Cancelar' }))
    expect(api.updateUser).not.toHaveBeenCalled()
  })

  it('reactivates at once, since nothing is lost', async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Reactivar bea' }))
    expect(api.updateUser).toHaveBeenCalledExactlyOnceWith(3, { active: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the reason when the server refuses, for example the last administrator', async () => {
    vi.mocked(api.updateUser).mockRejectedValue(new ApiError('debe quedar al menos un administrador activo', 409))
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Reactivar bea' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('debe quedar al menos un administrador activo')
  })
})

describe('UsersPage: resetting a password', () => {
  it('asks first, then shows the new temporary password once', async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Restablecer contraseña de ana' }))
    const ask = dialog('Restablecer contraseña')
    expect(ask.getByText(/cerrará sus sesiones/i)).toBeInTheDocument()
    await userEvent.click(ask.getByRole('button', { name: 'Restablecer' }))

    expect(api.resetUserPassword).toHaveBeenCalledExactlyOnceWith(2)
    const shown = dialog('Contraseña temporal')
    expect(shown.getByText('Nw8sD3fG6kLp4aYe7uMx')).toBeInTheDocument()
    expect(shown.getByText(/ana/)).toBeInTheDocument()
    await userEvent.click(shown.getByRole('button', { name: 'Listo' }))
    expect(screen.queryByText('Nw8sD3fG6kLp4aYe7uMx')).not.toBeInTheDocument()
  })

  it('does nothing when cancelled', async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Restablecer contraseña de ana' }))
    await userEvent.click(dialog('Restablecer contraseña').getByRole('button', { name: 'Cancelar' }))
    expect(api.resetUserPassword).not.toHaveBeenCalled()
  })
})

describe('UsersPage: deleting', () => {
  it('needs the username typed before the button works', async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar ana' }))
    const d = dialog('Eliminar usuario')
    expect(d.getByText(/todos sus datos/i)).toBeInTheDocument()
    expect(d.getByText(/no se puede deshacer/i)).toBeInTheDocument()
    const confirm = d.getByRole('button', { name: 'Eliminar usuario' })
    expect(confirm).toBeDisabled()

    await userEvent.type(d.getByLabelText(/escribe ana/i), 'bea')
    expect(confirm).toBeDisabled()
    await userEvent.clear(d.getByLabelText(/escribe ana/i))
    await userEvent.type(d.getByLabelText(/escribe ana/i), 'ana')
    expect(confirm).toBeEnabled()
    await userEvent.click(confirm)

    expect(api.deleteUser).toHaveBeenCalledExactlyOnceWith(2)
    await waitFor(() => expect(api.listUsers).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not accept a different case or extra spaces', async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar ana' }))
    const d = dialog('Eliminar usuario')
    await userEvent.type(d.getByLabelText(/escribe ana/i), 'Ana')
    expect(d.getByRole('button', { name: 'Eliminar usuario' })).toBeDisabled()
  })

  it('deletes nothing when cancelled', async () => {
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar ana' }))
    await userEvent.click(dialog('Eliminar usuario').getByRole('button', { name: 'Cancelar' }))
    expect(api.deleteUser).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the reason inside the dialog when the server refuses', async () => {
    vi.mocked(api.deleteUser).mockRejectedValue(new ApiError('no se puede eliminar', 409))
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Eliminar ana' }))
    const d = dialog('Eliminar usuario')
    await userEvent.type(d.getByLabelText(/escribe ana/i), 'ana')
    await userEvent.click(d.getByRole('button', { name: 'Eliminar usuario' }))
    expect(await d.findByRole('alert')).toHaveTextContent('no se puede eliminar')
  })
})

describe('UsersPage: the activity log follows the changes', () => {
  it('reads the log again after an action', async () => {
    render(<UsersPage />)
    await screen.findByRole('heading', { name: 'Actividad' })
    await waitFor(() => expect(api.listAudit).toHaveBeenCalledTimes(1))
    await userEvent.click(await screen.findByRole('button', { name: 'Reactivar bea' }))
    await waitFor(() => expect(api.listAudit).toHaveBeenCalledTimes(2))
  })
})

describe('UsersPage: a refresh that fails after a change was saved', () => {
  it('says the change was saved, so it is not tried again', async () => {
    vi.mocked(api.listUsers).mockResolvedValueOnce([root, ana, bea, cris, dani]).mockRejectedValueOnce(new Error('Failed to fetch'))
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Reactivar bea' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('el cambio sí se guardó')
    expect(alert).toHaveTextContent('Recarga la página')
    expect(api.updateUser).toHaveBeenCalledTimes(1)
  })

  it('says it also after creating an account, with the temporary password still shown', async () => {
    vi.mocked(api.listUsers).mockResolvedValueOnce([root, ana, bea, cris, dani]).mockRejectedValueOnce(new Error('Failed to fetch'))
    render(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Agregar usuario' }))
    await userEvent.type(dialog('Nuevo usuario').getByLabelText('Usuario'), 'eli')
    await userEvent.click(dialog('Nuevo usuario').getByRole('button', { name: 'Crear' }))
    expect(await screen.findByRole('dialog', { name: 'Contraseña temporal' })).toBeInTheDocument()
    expect(await screen.findByText(/el cambio sí se guardó/)).toBeInTheDocument()
  })
})
