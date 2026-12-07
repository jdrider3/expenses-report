import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import SignupForm from './SignupForm'

vi.mock('../auth', () => ({ useAuth: vi.fn() }))

const signup = vi.fn<(u: string, p: string) => Promise<void>>()

beforeEach(() => {
  vi.clearAllMocks()
  signup.mockResolvedValue(undefined)
  vi.mocked(useAuth).mockReturnValue({ status: 'anonymous', user: null, notice: '', login: vi.fn(), signup, logout: vi.fn(), changePassword: vi.fn(), retry: vi.fn() })
})

const send = async (user: string, password: string, repeated = password) => {
  render(<SignupForm />)
  if (user) await userEvent.type(screen.getByLabelText('Usuario'), user)
  await userEvent.type(screen.getByLabelText(/^Contraseña/), password)
  await userEvent.type(screen.getByLabelText('Repite la contraseña'), repeated)
  await userEvent.click(screen.getByRole('button', { name: 'Crear cuenta' }))
}

describe('SignupForm', () => {
  it('creates the account with the trimmed username', async () => {
    await send(' nuevo ', 'a long enough password')
    expect(signup).toHaveBeenCalledExactlyOnceWith('nuevo', 'a long enough password')
  })

  it.each([
    ['a b', 'a long enough password', 'a long enough password', 'El usuario solo puede tener'],
    ['nuevo', 'short', 'short', 'al menos 12 caracteres'],
    ['nuevo', 'a long enough password', 'another password!', 'Las contraseñas no coinciden.'],
  ])('explains a mistake before sending (%s / %s)', async (user, password, repeated, text) => {
    await send(user, password, repeated)
    expect(screen.getByRole('alert')).toHaveTextContent(text)
    expect(signup).not.toHaveBeenCalled()
  })

  it.each([
    [new ApiError('x', 409, 'signup_full'), 'Ya no quedan cupos'],
    [new ApiError('x', 409), 'Ese usuario ya existe'],
    [new ApiError('x', 429, 'signup_limit'), 'ya se crearon varias cuentas'],
    [new ApiError('x', 429), 'Demasiados intentos'],
    [new ApiError('x', 500), 'No se pudo crear la cuenta'],
  ])('explains what the server answered', async (error, text) => {
    signup.mockRejectedValue(error)
    await send('nuevo', 'a long enough password')
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
  })
})
