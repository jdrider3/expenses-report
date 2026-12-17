import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type Board } from '../api'
import { account } from '../test/fixtures'
import { useTour } from '../ui/tour'
import BoardLayout from './BoardLayout'

vi.mock('../auth', () => ({ useAuth: () => ({ user: account({ tourDone: false }), logout: vi.fn(), setTourDone: vi.fn() }) }))
vi.mock('../api', () => ({ api: { listBoards: vi.fn(), onBoardDenied: vi.fn(() => () => {}), notificationCount: vi.fn().mockResolvedValue({ unread: 0 }) } }))

function Page() {
  return <p>{useTour().eligible ? 'con guía' : 'sin guía'}</p>
}

const setup = (id: number) =>
  render(
    <MemoryRouter initialEntries={[`/tableros/${id}`]}>
      <Routes>
        <Route path="/tableros/:boardId" element={<BoardLayout />}><Route index element={<Page />} /></Route>
      </Routes>
    </MemoryRouter>,
  )

const BOARDS: Board[] = [
  { id: 1, name: 'Personal', icon: 'personal', access: 'owner' },
  { id: 2, name: 'De Ana', icon: 'home', access: 'edit', owner: 'ana' },
  { id: 3, name: 'De Bea', icon: 'home', access: 'view', owner: 'bea' },
]

beforeEach(() => vi.mocked(api.listBoards).mockResolvedValue(BOARDS))

describe('BoardLayout and the first-run guide', () => {
  it('offers the guide in a board the user owns', async () => {
    setup(1)
    expect(await screen.findByText('con guía')).toBeInTheDocument()
  })

  it.each([2, 3])('does not offer it in a board shared by someone else (%i)', async (id) => {
    setup(id)
    expect(await screen.findByText('sin guía')).toBeInTheDocument()
  })
})
