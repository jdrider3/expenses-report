import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { useCrumb } from '../ui/crumb'
import AppShell from './AppShell'

vi.mock('../api', () => ({ api: { notificationCount: vi.fn().mockResolvedValue({ unread: 2 }), listNotifications: vi.fn().mockResolvedValue([]) } }))
const logout = vi.fn()
vi.mock('../auth', () => ({ useAuth: () => ({ user: { username: 'ana' }, logout }) }))

function Page({ name = '' }) {
  useCrumb(name)
  return <p>contenido</p>
}

const renderAt = (path: string, name?: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell selector={<button type="button">Casa</button>}><Page name={name} /></AppShell>
    </MemoryRouter>,
  )

const rail = () => within(screen.getByRole('navigation', { name: 'Funciones' }))
const crumbs = () => within(screen.getByRole('navigation', { name: 'Ruta' }))

describe('AppShell', () => {
  it.each([
    ['/tableros/1', 'Meses'],
    ['/tableros/1/meses/3', 'Meses'],
    ['/tableros/1/plantillas', 'Recurrentes'],
    ['/tableros/1/deudas/4', 'Deudas'],
  ])('marks the feature at %s', (path, name) => {
    renderAt(path)
    expect(rail().getByRole('link', { name })).toHaveAttribute('aria-current', 'page')
    expect(rail().getAllByRole('link').filter((l) => l.hasAttribute('aria-current'))).toHaveLength(1)
    expect(crumbs().getByText(name)).toHaveAttribute('aria-current', 'page')
  })

  it('keeps the rail inside the open board', () => {
    renderAt('/tableros/2/deudas')
    expect(rail().getByRole('link', { name: 'Meses' })).toHaveAttribute('href', '/tableros/2')
    expect(rail().getByRole('link', { name: 'Recurrentes' })).toHaveAttribute('href', '/tableros/2/plantillas')
  })

  it('ends the breadcrumb with what the page names, linking back to its feature', () => {
    renderAt('/tableros/1/meses/3', 'Diciembre 2026')
    expect(crumbs().getByText('Diciembre 2026')).toHaveAttribute('aria-current', 'page')
    expect(crumbs().getByRole('link', { name: 'Meses' })).toHaveAttribute('href', '/tableros/1')
  })

  it('has the bell of the inbox in the top bar', async () => {
    renderAt('/tableros/1')
    expect(await screen.findByRole('button', { name: 'Avisos, 2 sin leer' })).toBeInTheDocument()
  })

  it('shows only the logo and the account without a board', async () => {
    render(<MemoryRouter><AppShell><p>Cargando…</p></AppShell></MemoryRouter>)
    expect(screen.getByRole('img', { name: 'Mis Finanzas App' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(logout).toHaveBeenCalled()
  })
})
