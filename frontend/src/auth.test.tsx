import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'
import { AuthProvider, useAuth } from './auth'
import { account } from './test/fixtures'

vi.mock('./api', () => ({
  ApiError: class extends Error { status = 0 },
  api: { me: vi.fn(), setTourDone: vi.fn(), onSessionEvent: vi.fn(() => () => {}) },
}))

function Probe() {
  const { user, setTourDone } = useAuth()
  return (
    <>
      <p>{user ? `guía ${user.tourDone ? 'cerrada' : 'pendiente'}` : 'sin cuenta'}</p>
      <button type="button" onClick={() => setTourDone(true)}>cerrar</button>
    </>
  )
}

beforeEach(() => vi.clearAllMocks())

describe('AuthProvider', () => {
  it('takes the account the server returns after closing the first-run guide', async () => {
    vi.mocked(api.me).mockResolvedValue(account({ tourDone: false }))
    vi.mocked(api.setTourDone).mockResolvedValue(account({ tourDone: true }))
    render(<AuthProvider><Probe /></AuthProvider>)
    expect(await screen.findByText('guía pendiente')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'cerrar' }))
    expect(api.setTourDone).toHaveBeenCalledWith(true)
    expect(await screen.findByText('guía cerrada')).toBeInTheDocument()
  })
})
