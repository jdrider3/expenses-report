import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import Logo, { APP_NAME } from './Logo'

describe('Logo', () => {
  it('is announced as the app name alone', () => {
    render(<Logo />)
    expect(APP_NAME).toBe('Mis Finanzas App')
    expect(screen.getByRole('img', { name: 'Mis Finanzas App' })).toBeInTheDocument()
  })

  it('shows the wallet icon beside the written name', () => {
    const { container } = render(<Logo />)
    expect(container.querySelector('img')).toHaveAttribute('src', '/icon.svg')
    expect(container.querySelector('img')).toHaveAttribute('alt', '')
    expect(screen.getByText('Mis Finanzas')).toBeInTheDocument()
    expect(screen.getByText('App')).toBeInTheDocument()
  })

  it('keeps the name on one line when small and stacks it when large', () => {
    const { rerender } = render(<Logo />)
    expect(screen.getByText('App').parentElement).not.toHaveClass('flex-col')
    expect(screen.getByRole('img').querySelector('img')).toHaveClass('size-8')
    rerender(<Logo size="lg" />)
    expect(screen.getByText('App').parentElement).toHaveClass('flex-col')
    expect(screen.getByRole('img').querySelector('img')).toHaveClass('size-12')
  })
})
