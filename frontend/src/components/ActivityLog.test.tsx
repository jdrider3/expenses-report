import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type AuditEvent } from '../api'
import ActivityLog from './ActivityLog'

vi.mock('../api', () => ({ api: { listAudit: vi.fn() } }))

const event = (over: Partial<AuditEvent> = {}): AuditEvent => ({
  id: 1, at: '2026-03-01T14:05:00Z', actor: 'root', action: 'user.create', target: 'ana', detail: 'role=user email=ana@example.com login=password', ip: '192.0.2.9', ...over,
})

const page = (from: number, count: number) => Array.from({ length: count }, (_, i) => event({ id: from - i, actor: `actor${from - i}` }))

beforeEach(() => vi.clearAllMocks())

describe('ActivityLog', () => {
  it('says it is loading, then lists what happened, newest first as the server sends it', async () => {
    vi.mocked(api.listAudit).mockResolvedValue([event({ id: 2, actor: 'root', action: 'user.delete', target: 'bea' }), event({ id: 1 })])
    render(<ActivityLog />)
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Actividad' })).toBeInTheDocument()

    const rows = (await screen.findAllByRole('row')).slice(1) // without the header
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('Eliminó la cuenta')).toBeInTheDocument()
    expect(within(rows[0]).getByText('bea')).toBeInTheDocument()
    expect(within(rows[1]).getByText('Creó la cuenta')).toBeInTheDocument()
    expect(within(rows[1]).getByText('root')).toBeInTheDocument()
    expect(within(rows[1]).getByText('ana')).toBeInTheDocument()
    expect(within(rows[1]).getByText('192.0.2.9')).toBeInTheDocument()
    expect(within(rows[1]).getByText(/2026/)).toBeInTheDocument()
  })

  it.each([
    ['user.create', 'Creó la cuenta'],
    ['user.update', 'Modificó la cuenta'],
    ['user.deactivate', 'Desactivó la cuenta'],
    ['user.activate', 'Reactivó la cuenta'],
    ['user.password_reset', 'Restableció la contraseña'],
    ['user.delete', 'Eliminó la cuenta'],
    ['user.signup', 'Se registró'],
    ['login.success', 'Inició sesión'],
    ['login.failure', 'Intento de inicio de sesión fallido'],
  ])('describes %s in words', async (action, words) => {
    vi.mocked(api.listAudit).mockResolvedValue([event({ action })])
    render(<ActivityLog />)
    expect(await screen.findByText(words)).toBeInTheDocument()
  })

  it('shows an action it does not know as it is, instead of hiding it', async () => {
    vi.mocked(api.listAudit).mockResolvedValue([event({ action: 'user.something_new' })])
    render(<ActivityLog />)
    expect(await screen.findByText('user.something_new')).toBeInTheDocument()
  })

  it('says how a sign-in was made', async () => {
    vi.mocked(api.listAudit).mockResolvedValue([
      event({ id: 3, action: 'login.success', detail: 'google', target: undefined }),
      event({ id: 4, action: 'login.success', detail: 'microsoft', target: undefined }),
      event({ id: 2, action: 'login.failure', detail: 'password', target: undefined, actor: '(desconocido)' }),
    ])
    render(<ActivityLog />)
    expect(await screen.findByText('con Google')).toBeInTheDocument()
    expect(screen.getByText('con Microsoft')).toBeInTheDocument()
    expect(screen.getByText('con contraseña')).toBeInTheDocument()
    expect(screen.getByText('(desconocido)')).toBeInTheDocument()
  })

  it('has a friendly empty state', async () => {
    vi.mocked(api.listAudit).mockResolvedValue([])
    render(<ActivityLog />)
    expect(await screen.findByText('Todavía no hay actividad.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument()
  })

  it('shows the error when the log cannot be read', async () => {
    vi.mocked(api.listAudit).mockRejectedValue(new Error('no tienes acceso a esto'))
    render(<ActivityLog />)
    expect(await screen.findByRole('alert')).toHaveTextContent('no tienes acceso a esto')
  })

  it('pages: Ver más appends the next page and disappears after the last one', async () => {
    vi.mocked(api.listAudit).mockResolvedValueOnce(page(100, 50)).mockResolvedValueOnce(page(50, 50)).mockResolvedValueOnce(page(0, 3))
    render(<ActivityLog />)
    await screen.findByText('actor100')
    expect(api.listAudit).toHaveBeenLastCalledWith({ limit: 50 })

    await userEvent.click(screen.getByRole('button', { name: 'Ver más' }))
    expect(await screen.findByText('actor1')).toBeInTheDocument()
    expect(api.listAudit).toHaveBeenLastCalledWith({ limit: 50, before: 51 }) // the id of the last event seen
    expect(screen.getByText('actor100')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Ver más' }))
    expect(api.listAudit).toHaveBeenLastCalledWith({ limit: 50, before: 1 })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument()) // a short page is the last
    expect(screen.getAllByRole('row')).toHaveLength(1 + 50 + 50 + 3)
  })

  it('starts over when told to refresh, and when the page says something changed', async () => {
    vi.mocked(api.listAudit).mockResolvedValue([event({ id: 1 })])
    const { rerender } = render(<ActivityLog />)
    await screen.findByText('Creó la cuenta')

    vi.mocked(api.listAudit).mockResolvedValue([event({ id: 2, action: 'user.delete' }), event({ id: 1 })])
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
    expect(await screen.findByText('Eliminó la cuenta')).toBeInTheDocument()
    expect(api.listAudit).toHaveBeenLastCalledWith({ limit: 50 })

    vi.mocked(api.listAudit).mockResolvedValue([event({ id: 3, action: 'user.activate' })])
    rerender(<ActivityLog key={1} />)
    expect(await screen.findByText('Reactivó la cuenta')).toBeInTheDocument()
    expect(screen.queryByText('Eliminó la cuenta')).not.toBeInTheDocument()
  })

  it('does not let Ver más be pressed twice while a page is on its way', async () => {
    let finish!: (e: AuditEvent[]) => void
    vi.mocked(api.listAudit).mockResolvedValueOnce(page(100, 50)).mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    render(<ActivityLog />)
    await screen.findByText('actor100')
    await userEvent.click(screen.getByRole('button', { name: 'Ver más' }))
    expect(screen.getByRole('button', { name: 'Ver más' })).toBeDisabled()
    finish([])
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument())
    expect(api.listAudit).toHaveBeenCalledTimes(2)
  })
})
