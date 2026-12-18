import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubScreen } from '../test/screen'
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
    ['/tableros/1/plantillas', 'Plan Mensual'],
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
    expect(rail().getByRole('link', { name: 'Plan Mensual' })).toHaveAttribute('href', '/tableros/2/plantillas')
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

describe('AppShell on a phone', () => {
  afterEach(() => { vi.unstubAllGlobals(); logout.mockClear() })

  it('puts the features and the inbox in one bar, with no rail or breadcrumb', async () => {
    stubScreen(true)
    renderAt('/tableros/2/deudas')
    expect(rail().getByRole('link', { name: 'Deudas' })).toHaveAttribute('aria-current', 'page')
    expect(rail().getByRole('link', { name: 'Meses' })).toHaveAttribute('href', '/tableros/2')
    expect(await rail().findByRole('button', { name: 'Avisos, 2 sin leer' })).toHaveTextContent('Avisos')
    expect(screen.getAllByRole('button', { name: /^Avisos/ })).toHaveLength(1)
    expect(screen.queryByRole('navigation', { name: 'Ruta' })).not.toBeInTheDocument()
  })

  it('names the feature in the top bar, with a way back from a page inside it', () => {
    stubScreen(true)
    renderAt('/tableros/1/meses/3', 'Diciembre 2026')
    expect(screen.getByRole('banner')).toHaveTextContent('Meses')
    expect(screen.getByRole('link', { name: 'Volver a Meses' })).toHaveAttribute('href', '/tableros/1/meses')
  })

  it('has no way back on the start page of a feature', () => {
    stubScreen(true)
    renderAt('/tableros/1/plantillas')
    expect(screen.getByRole('banner')).toHaveTextContent('Plan Mensual')
    expect(screen.queryByRole('link', { name: /^Volver/ })).not.toBeInTheDocument()
  })

  it('keeps the name and the way out behind the account button', async () => {
    stubScreen(true)
    renderAt('/tableros/1')
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
    const account = screen.getByRole('button', { name: 'Cuenta' })
    await userEvent.click(account)
    expect(screen.getByText('ana')).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByText('ana')).not.toBeInTheDocument()
    expect(account).toHaveFocus()
    await userEvent.click(account)
    await userEvent.click(screen.getByText('contenido'))
    expect(screen.queryByRole('button', { name: 'Cerrar sesión' })).not.toBeInTheDocument()
    await userEvent.click(account)
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(logout).toHaveBeenCalled()
  })

  it('offers only the inbox and the account without a board', () => {
    stubScreen(true)
    render(<MemoryRouter><AppShell><p>Cargando…</p></AppShell></MemoryRouter>)
    expect(rail().queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cuenta' })).toBeInTheDocument()
  })
})

describe('AppShell when the screen crosses the phone width', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('keeps the page as it was, both ways', async () => {
    const screenSize = stubScreen(true)
    render(<MemoryRouter><AppShell><input aria-label="Nombre" /></AppShell></MemoryRouter>)
    const field = screen.getByRole('textbox', { name: 'Nombre' })
    await userEvent.type(field, 'Moto')
    for (const phone of [false, true]) {
      act(() => screenSize.set(phone))
      expect(screen.getByRole('textbox', { name: 'Nombre' })).toBe(field)
      expect(field).toHaveValue('Moto')
    }
  })
})
