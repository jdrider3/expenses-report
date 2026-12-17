import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { account } from '../test/fixtures'
import ChangePasswordPage from './ChangePasswordPage'

vi.mock('../auth', () => ({ useAuth: vi.fn() }))

const changePassword = vi.fn<(c: string, n: string) => Promise<void>>()
const logout = vi.fn<() => Promise<void>>()

const setup = () => {
  vi.mocked(useAuth).mockReturnValue({
    status: 'authenticated', user: account({ mustChangePassword: true }), notice: '', login: vi.fn(), logout, changePassword, setTourDone: vi.fn(), retry: vi.fn(),
  })
  return render(<ChangePasswordPage />)
}

const fill = async (current: string, next: string, repeat: string) => {
  await userEvent.type(screen.getByLabelText('Contraseña actual'), current)
  await userEvent.type(screen.getByLabelText('Contraseña nueva'), next)
  await userEvent.type(screen.getByLabelText('Repite la contraseña nueva'), repeat)
}
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Cambiar contraseña' }))

const OLD = 'temporary-pass-1'
const NEW = 'a-brand-new-password'

beforeEach(() => {
  vi.clearAllMocks()
  changePassword.mockResolvedValue(undefined)
  logout.mockResolvedValue(undefined)
})

describe('ChangePasswordPage', () => {
  it('explains why it is shown and hides every password', () => {
    setup()
    expect(screen.getByRole('img', { name: 'Mis Finanzas App' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Cambia tu contraseña' })).toBeInTheDocument()
    expect(screen.getByText(/antes de continuar/)).toBeInTheDocument()
    for (const label of ['Contraseña actual', 'Contraseña nueva', 'Repite la contraseña nueva']) {
      expect(screen.getByLabelText(label)).toHaveAttribute('type', 'password')
    }
    expect(screen.getByLabelText('Contraseña nueva')).toHaveAttribute('autocomplete', 'new-password')
  })

  it('says up front how long the new password must be', () => {
    setup()
    expect(screen.getByText('Mínimo 12 caracteres')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña nueva')).toHaveAccessibleDescription('Mínimo 12 caracteres')
  })

  it('explains a busy server like the sign-in form does', async () => {
    changePassword.mockRejectedValue(new ApiError('el servidor está ocupado', 503))
    setup()
    await fill(OLD, NEW, NEW)
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('El servidor está ocupado. Inténtalo de nuevo en unos segundos.')
  })

  it('sends the current and the new password', async () => {
    setup()
    await fill(OLD, NEW, NEW)
    await submit()
    expect(changePassword).toHaveBeenCalledExactlyOnceWith(OLD, NEW)
  })

  it.each([
    ['too short', OLD, 'too-short-1', 'too-short-1', 'La contraseña nueva debe tener al menos 12 caracteres.'],
    ['not repeated correctly', OLD, NEW, `${NEW}x`, 'Las contraseñas nuevas no coinciden.'],
    ['the same as the current one', OLD, OLD, OLD, 'La contraseña nueva debe ser distinta de la actual.'],
  ])('does not send a new password that is %s', async (_name, current, next, repeat, message) => {
    setup()
    await fill(current, next, repeat)
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('counts characters, not bytes, like the server', async () => {
    setup()
    await fill(OLD, 'ñññññññññññá', 'ñññññññññññá') // 12 characters, 24 bytes
    await submit()
    expect(changePassword).toHaveBeenCalledTimes(1)
  })

  it('shows what the server answers, such as a wrong current password', async () => {
    changePassword.mockRejectedValue(new ApiError('la contraseña actual no es correcta', 400))
    setup()
    await fill(OLD, NEW, NEW)
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('la contraseña actual no es correcta')
  })

  it('explains too many attempts and unexpected failures', async () => {
    changePassword.mockRejectedValueOnce(new ApiError('demasiados intentos', 429))
    setup()
    await fill(OLD, NEW, NEW)
    await submit()
    expect(await screen.findByRole('alert')).toHaveTextContent('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.')

    changePassword.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await submit()
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cambiar la contraseña. Inténtalo de nuevo.'))
  })

  it('disables the button while the request runs', async () => {
    let finish!: () => void
    changePassword.mockReturnValue(new Promise<void>((resolve) => { finish = resolve }))
    setup()
    await fill(OLD, NEW, NEW)
    await submit()
    expect(screen.getByRole('button', { name: 'Cambiar contraseña' })).toBeDisabled()
    finish()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cambiar contraseña' })).toBeEnabled())
  })

  it('lets the user sign out instead', async () => {
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(logout).toHaveBeenCalled()
  })
})
