import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import NotificationBell, { POLL_MS } from './NotificationBell'

vi.mock('../api', () => ({
  api: { notificationCount: vi.fn(), listNotifications: vi.fn(), readNotification: vi.fn(), dismissNotification: vi.fn() },
}))

const renderBell = () => render(<MemoryRouter><NotificationBell /></MemoryRouter>)

beforeEach(() => {
  vi.mocked(api.notificationCount).mockReset().mockResolvedValue({ unread: 0 })
  vi.mocked(api.listNotifications).mockReset().mockResolvedValue([])
})
afterEach(() => vi.useRealTimers())

describe('NotificationBell', () => {
  it('shows no badge without unread notices', async () => {
    renderBell()
    expect(await screen.findByRole('button', { name: 'Avisos' })).toBeInTheDocument()
    expect(api.notificationCount).toHaveBeenCalledTimes(1)
  })

  it('shows the unread count and caps it at 9+', async () => {
    vi.mocked(api.notificationCount).mockResolvedValue({ unread: 3 })
    const { unmount } = renderBell()
    expect(await screen.findByRole('button', { name: 'Avisos, 3 sin leer' })).toHaveTextContent('3')
    unmount()
    vi.mocked(api.notificationCount).mockResolvedValue({ unread: 14 })
    renderBell()
    expect(await screen.findByRole('button', { name: 'Avisos, 14 sin leer' })).toHaveTextContent('9+')
  })

  it('asks again every minute and stops when it is removed', async () => {
    vi.useFakeTimers()
    const { unmount } = renderBell()
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MS) })
    expect(api.notificationCount).toHaveBeenCalledTimes(2)
    vi.mocked(api.notificationCount).mockResolvedValue({ unread: 1 })
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MS) })
    expect(screen.getByRole('button', { name: 'Avisos, 1 sin leer' })).toBeInTheDocument()
    unmount()
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MS * 2) })
    expect(api.notificationCount).toHaveBeenCalledTimes(3)
  })

  it('keeps the last count when the server cannot answer', async () => {
    vi.useFakeTimers()
    vi.mocked(api.notificationCount).mockResolvedValueOnce({ unread: 2 }).mockRejectedValue(new Error('sin conexión'))
    renderBell()
    await act(async () => { await vi.advanceTimersByTimeAsync(POLL_MS) })
    expect(screen.getByRole('button', { name: 'Avisos, 2 sin leer' })).toBeInTheDocument()
  })

  it('recounts when the inbox is opened', async () => {
    renderBell()
    await userEvent.click(await screen.findByRole('button', { name: 'Avisos' }))
    expect(api.notificationCount).toHaveBeenCalledTimes(2)
  })

  it('opens the inbox and closes it again', async () => {
    renderBell()
    await userEvent.click(await screen.findByRole('button', { name: 'Avisos' }))
    expect(await screen.findByRole('dialog', { name: 'Avisos' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
