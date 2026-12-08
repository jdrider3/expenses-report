import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import MicrosoftSignInButton from './MicrosoftSignInButton'

describe('MicrosoftSignInButton', () => {
  it('is a plain link to the server that says it is redirecting once pressed', async () => {
    render(<MicrosoftSignInButton />)
    const link = screen.getByRole('link', { name: 'Iniciar sesión con Microsoft' })
    expect(link).toHaveAttribute('href', '/api/auth/microsoft/start')
    link.addEventListener('click', (e) => e.preventDefault())
    await userEvent.click(link)
    expect(screen.getByRole('link', { name: 'Redirigiendo a Microsoft…' })).toBeInTheDocument()
  })
})
