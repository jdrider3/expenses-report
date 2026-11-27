import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import AppBar from './AppBar'

const renderAt = (path: string) => render(<MemoryRouter initialEntries={[path]}><AppBar /></MemoryRouter>)

describe('AppBar', () => {
  it('shows the app name and both links', () => {
    renderAt('/')
    expect(screen.getByText('Finanzas')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Meses' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Gastos e ingresos recurrentes' })).toHaveAttribute('href', '/plantillas')
  })

  it('marks Meses as the current page on the home route', () => {
    renderAt('/')
    expect(screen.getByRole('link', { name: 'Meses' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Gastos e ingresos recurrentes' })).not.toHaveAttribute('aria-current')
  })

  it('marks the recurring-items link as current on /plantillas', () => {
    renderAt('/plantillas')
    expect(screen.getByRole('link', { name: 'Gastos e ingresos recurrentes' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Meses' })).not.toHaveAttribute('aria-current')
  })

  it('keeps Meses inactive on a month page', () => {
    renderAt('/meses/3')
    expect(screen.getByRole('link', { name: 'Meses' })).not.toHaveAttribute('aria-current')
  })
})
