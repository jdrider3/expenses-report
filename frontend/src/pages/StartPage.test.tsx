import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api'
import { stubScreen } from '../test/screen'
import StartPage from './StartPage'

vi.mock('../api', () => ({ api: { listMonths: vi.fn() } }))
vi.mock('./MonthsPage', () => ({ default: () => <p>lista de meses</p> }))

const setup = () =>
  render(
    <MemoryRouter initialEntries={['/tableros/2']}>
      <Routes>
        <Route path="/tableros/:boardId" element={<StartPage />} />
        <Route path="/tableros/:boardId/meses/:id" element={<p>mes abierto</p>} />
      </Routes>
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 10, 12))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('StartPage', () => {
  it('is the list of months on a wide screen', () => {
    setup()
    expect(screen.getByText('lista de meses')).toBeInTheDocument()
    expect(api.listMonths).not.toHaveBeenCalled()
  })

  it('does not leave the list when a wide screen becomes a phone', () => {
    const screenSize = stubScreen(false)
    setup()
    act(() => screenSize.set(true))
    expect(screen.getByText('lista de meses')).toBeInTheDocument()
    expect(api.listMonths).not.toHaveBeenCalled()
  })

  it('opens the current month on a phone', async () => {
    stubScreen(true)
    vi.mocked(api.listMonths).mockResolvedValue([{ id: 7, year: 2026, month: 12, savingsBase: 0 }])
    setup()
    expect(await screen.findByText('mes abierto')).toBeInTheDocument()
  })

  it.each([
    ['there is no current month', () => vi.mocked(api.listMonths).mockResolvedValue([{ id: 6, year: 2026, month: 11, savingsBase: 0 }])],
    ['the months cannot be read', () => vi.mocked(api.listMonths).mockRejectedValue(new Error('sin conexión'))],
  ])('is the list on a phone when %s', async (_, arrange) => {
    stubScreen(true)
    arrange()
    setup()
    expect(await screen.findByText('lista de meses')).toBeInTheDocument()
  })
})
