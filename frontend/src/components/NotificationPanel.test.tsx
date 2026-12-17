import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { notice } from '../test/fixtures'
import NotificationPanel from './NotificationPanel'

vi.mock('../api', () => ({ api: { listNotifications: vi.fn(), readNotification: vi.fn(), dismissNotification: vi.fn() } }))

const DAY = 24 * 60 * 60

const INBOX = [
  notice({ id: 1, title: 'Arriendo vence hoy' }),
  notice({ id: 2, kind: 'due_soon', severity: 'warning', title: 'Internet vence mañana', read: true, createdAt: Math.floor(Date.now() / 1000) - 3 * DAY }),
  notice({ id: 3, kind: 'month_closed', severity: 'info', title: 'Se cerró octubre 2026', monthId: 4, createdAt: Math.floor(Date.now() / 1000) - 30 * DAY }),
  notice({ id: 4, kind: 'shared', severity: 'info', title: 'Compartieron el tablero «Viaje» contigo', boardId: 9, boardName: 'Viaje', monthId: undefined, detail: 'ana@x.co · puedes editarlo' }),
  notice({ id: 5, kind: 'due_today', title: 'La cuota de Carro vence hoy', debtId: 6, monthId: undefined, boardId: 2, boardName: 'Personal' }),
]

const onClose = vi.fn()
const onChange = vi.fn()
const renderPanel = () =>
  render(
    <MemoryRouter initialEntries={['/inicio']}>
      <Routes>
        <Route path="/inicio" element={<NotificationPanel onClose={onClose} onChange={onChange} />} />
        <Route path="*" element={<p>otra pantalla</p>} />
      </Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.listNotifications).mockResolvedValue(INBOX)
  vi.mocked(api.readNotification).mockResolvedValue(undefined)
  vi.mocked(api.dismissNotification).mockResolvedValue(undefined)
})

describe('NotificationPanel', () => {
  it('lists the notices grouped by day, with their board and what is still unread', async () => {
    renderPanel()
    const today = await screen.findByRole('region', { name: 'Hoy' })
    expect(within(today).getByRole('link', { name: /Arriendo vence hoy/ })).toBeInTheDocument()
    expect(within(today).getByText(/Casa · hace 1 h/)).toBeInTheDocument()
    expect(within(today).getAllByRole('img', { name: 'Sin leer' })).toHaveLength(3)
    expect(within(screen.getByRole('region', { name: 'Esta semana' })).getByRole('link', { name: /Internet vence mañana/ })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Antes' })).getByRole('link', { name: /Se cerró octubre/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Internet vence mañana/ })).not.toHaveTextContent('Sin leer')
  })

  it('filters with the tabs and says when a tab is empty', async () => {
    vi.mocked(api.listNotifications).mockResolvedValue([INBOX[0]])
    renderPanel()
    await screen.findByRole('link', { name: /Arriendo/ })
    await userEvent.click(screen.getByRole('tab', { name: 'Tableros' }))
    expect(screen.getByRole('tab', { name: 'Tableros' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('Nada por aquí.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('tab', { name: 'Pagos' }))
    expect(screen.getByRole('link', { name: /Arriendo/ })).toBeInTheDocument()
  })

  it('shows an overdue payment in red under Pagos', async () => {
    vi.mocked(api.listNotifications).mockResolvedValue([notice({ id: 9, kind: 'overdue', title: 'Arriendo venció hace 3 días' })])
    renderPanel()
    await userEvent.click(await screen.findByRole('tab', { name: 'Pagos' }))
    const link = screen.getByRole('link', { name: /Arriendo venció hace 3 días/ })
    expect(link.querySelector('span')).toHaveClass('text-neg')
    await userEvent.click(screen.getByRole('tab', { name: 'Meses' }))
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it.each([
    ['a payment', 'Arriendo vence hoy', /otra pantalla/],
    ['a cuota', 'La cuota de Carro', /otra pantalla/],
    ['a share', 'Compartieron el tablero', /otra pantalla/],
  ])('goes to where %s is handled, marks it read and closes', async (_, title, screen2) => {
    renderPanel()
    await userEvent.click(await screen.findByRole('link', { name: new RegExp(title) }))
    expect(api.readNotification).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalled()
    await waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(await screen.findByText(screen2)).toBeInTheDocument()
  })

  it('links each item to its month, debt or board', async () => {
    renderPanel()
    expect(await screen.findByRole('link', { name: /Arriendo vence hoy/ })).toHaveAttribute('href', '/tableros/1/meses/7')
    expect(screen.getByRole('link', { name: /La cuota de Carro/ })).toHaveAttribute('href', '/tableros/2/deudas/6')
    expect(screen.getByRole('link', { name: /Compartieron/ })).toHaveAttribute('href', '/tableros/9')
  })

  it('does not mark as read what was already read', async () => {
    renderPanel()
    await userEvent.click(await screen.findByRole('link', { name: /Internet vence mañana/ }))
    expect(api.readNotification).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })

  it('dismisses an item and tells the bell', async () => {
    renderPanel()
    await userEvent.click(await screen.findByRole('button', { name: 'Descartar: Arriendo vence hoy' }))
    expect(api.dismissNotification).toHaveBeenCalledWith(1)
    await waitFor(() => expect(screen.queryByRole('link', { name: /Arriendo vence hoy/ })).not.toBeInTheDocument())
    expect(onChange).toHaveBeenCalled()
    expect(screen.getByRole('link', { name: /La cuota de Carro/ })).toBeInTheDocument()
  })

  it('keeps the item and says why when it cannot be dismissed', async () => {
    vi.mocked(api.dismissNotification).mockRejectedValue(new Error('sin conexión'))
    renderPanel()
    await userEvent.click(await screen.findByRole('button', { name: 'Descartar: Arriendo vence hoy' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('sin conexión')
    expect(screen.getByRole('link', { name: /Arriendo vence hoy/ })).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('shows loading and then retries a failed load', async () => {
    vi.mocked(api.listNotifications).mockRejectedValueOnce(new Error('sin conexión'))
    renderPanel()
    expect(await screen.findByRole('alert')).toHaveTextContent('sin conexión')
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('link', { name: /Arriendo vence hoy/ })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a loading note while the inbox arrives', () => {
    vi.mocked(api.listNotifications).mockReturnValue(new Promise(() => {}))
    renderPanel()
    expect(screen.getByText('Cargando…')).toBeInTheDocument()
  })

  it('closes with the button, with Esc and when the backdrop is clicked', async () => {
    renderPanel()
    await screen.findByRole('link', { name: /Arriendo vence hoy/ })
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    fireEvent.click(screen.getByRole('dialog'))
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})
