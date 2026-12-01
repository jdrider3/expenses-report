import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import GoogleSignInButton from './GoogleSignInButton'

// jsdom cannot navigate; this keeps the click from trying while the component's own handler still runs.
const stopNavigation = (e: Event) => e.preventDefault()
beforeEach(() => document.addEventListener('click', stopNavigation))
afterEach(() => document.removeEventListener('click', stopNavigation))

describe('GoogleSignInButton', () => {
  it('is a real link to the server, named by its text (the logo is decorative)', () => {
    render(<GoogleSignInButton />)
    const link = screen.getByRole('link', { name: 'Iniciar sesión con Google' })
    expect(link).toHaveAttribute('href', '/api/auth/google/start')
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(link).not.toHaveAttribute('aria-busy', 'true')
  })

  it('says it is redirecting once clicked, so a second click does not look necessary', async () => {
    render(<GoogleSignInButton />)
    await userEvent.click(screen.getByRole('link', { name: 'Iniciar sesión con Google' }))
    const link = screen.getByRole('link', { name: 'Redirigiendo a Google…' })
    expect(link).toHaveAttribute('aria-busy', 'true')
    expect(link).toHaveAttribute('href', '/api/auth/google/start')
  })

  it('goes back to normal when the page is shown again from the back button', async () => {
    render(<GoogleSignInButton />)
    await userEvent.click(screen.getByRole('link', { name: 'Iniciar sesión con Google' }))
    expect(screen.getByRole('link', { name: 'Redirigiendo a Google…' })).toBeInTheDocument()

    act(() => { fireEvent(window, Object.assign(new Event('pageshow'), { persisted: true })) })
    expect(screen.getByRole('link', { name: 'Iniciar sesión con Google' })).toBeInTheDocument()
  })

  it('ignores a pageshow that is a normal load', async () => {
    render(<GoogleSignInButton />)
    await userEvent.click(screen.getByRole('link', { name: 'Iniciar sesión con Google' }))
    act(() => { fireEvent(window, Object.assign(new Event('pageshow'), { persisted: false })) })
    expect(screen.getByRole('link', { name: 'Redirigiendo a Google…' })).toBeInTheDocument()
  })
})
