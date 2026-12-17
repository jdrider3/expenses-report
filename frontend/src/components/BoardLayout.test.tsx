import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type Board } from '../api'
import BoardLayout from './BoardLayout'

vi.mock('../auth', () => ({ useAuth: () => ({ user: { username: 'ana' }, logout: vi.fn() }) }))
vi.mock('../api', () => ({ api: { listBoards: vi.fn(), createBoard: vi.fn(), updateBoard: vi.fn(), deleteBoard: vi.fn(), onBoardDenied: vi.fn(() => () => {}), notificationCount: vi.fn().mockResolvedValue({ unread: 0 }) } }))

const BOARDS: Board[] = [{ id: 1, name: 'Personal', icon: 'personal', access: 'owner' }, { id: 2, name: 'Casa', icon: 'home', access: 'owner' }]
const selector = () => screen.getByRole('button', { name: /^Tablero:/ })
const isOpen = (name: string) => expect(selector()).toHaveAccessibleName(`Tablero: ${name}`)
const choose = async (name: string) => {
  await userEvent.click(await screen.findByRole('button', { name: /^Tablero:/ }))
  await userEvent.click(within(screen.getByRole('navigation', { name: 'Tableros' })).getByRole('link', { name }))
}
const listed = async (name: string) => {
  await userEvent.click(selector())
  return within(screen.getByRole('navigation', { name: 'Tableros' })).queryByRole('link', { name })
}

function Page() {
  return <p>en {useLocation().pathname}</p>
}

const setup = (path = '/tableros/1') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/tableros/:boardId" element={<BoardLayout />}>
          <Route path="*" element={<Page />} />
          <Route index element={<Page />} />
        </Route>
        <Route path="*" element={<BoardLayout />} />
      </Routes>
    </MemoryRouter>,
  )

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const shows = (path: string) => screen.findByText(`en ${path}`)
const manage = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /^Tablero:/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Administrar tableros' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(api.listBoards).mockResolvedValue(BOARDS)
})

describe('BoardLayout: which board is shown', () => {
  it('opens the first board from the start page', async () => {
    setup('/')
    expect(await shows('/tableros/1')).toBeInTheDocument()
    isOpen('Personal')
  })

  it('comes back to the board used last, on the page asked for', async () => {
    localStorage.setItem('finanzas.board', '2')
    setup('/deudas/9')
    expect(await shows('/tableros/2/deudas')).toBeInTheDocument()
  })

  it('leaves a board that does not exist', async () => {
    setup('/tableros/99/deudas/3')
    expect(await shows('/tableros/1')).toBeInTheDocument()
  })

  it('switches board keeping the section but not the ids', async () => {
    setup('/tableros/1/deudas/3')
    await choose('Casa')
    expect(await shows('/tableros/2/deudas')).toBeInTheDocument()
    expect(localStorage.getItem('finanzas.board')).toBe('2')
  })

  it('goes to the months of the other board from a month', async () => {
    setup('/tableros/1/meses/3')
    await choose('Casa')
    expect(await shows('/tableros/2')).toBeInTheDocument()
  })

  it('shows the error and retries', async () => {
    vi.mocked(api.listBoards).mockRejectedValueOnce(new Error('sin conexión'))
    setup()
    expect(await screen.findByRole('alert')).toHaveTextContent('sin conexión')
    await click('Reintentar')
    expect(await shows('/tableros/1')).toBeInTheDocument()
  })
})

describe('BoardLayout: managing boards', () => {
  it('creates a board and opens it', async () => {
    // Like the server, which lists the new board when the boards are read again on arriving at its address.
    const created: Board = { id: 3, name: 'Viajes', icon: 'travel', access: 'owner' }
    vi.mocked(api.createBoard).mockImplementation(async () => { vi.mocked(api.listBoards).mockResolvedValue([...BOARDS, created]); return created })
    setup()
    await manage()
    await userEvent.type(screen.getByLabelText('Nuevo tablero'), ' Viajes ')
    await userEvent.click(screen.getByRole('radio', { name: 'Viajes' }))
    await click('Crear')
    expect(api.createBoard).toHaveBeenCalledWith('Viajes', 'travel')
    expect(await shows('/tableros/3')).toBeInTheDocument()
    isOpen('Viajes')
  })

  it('shows why a board could not be created', async () => {
    vi.mocked(api.createBoard).mockRejectedValue(new Error('ya tienes un tablero con ese nombre'))
    setup()
    await manage()
    await userEvent.type(screen.getByLabelText('Nuevo tablero'), 'Casa')
    await click('Crear')
    expect(await screen.findByRole('alert')).toHaveTextContent('ya tienes un tablero con ese nombre')
  })

  it('changes the name and icon of a board', async () => {
    vi.mocked(api.updateBoard).mockResolvedValue({ id: 2, name: 'Hogar', icon: 'savings', access: 'owner' })
    setup()
    await manage()
    await click('Editar Casa')
    expect(screen.getByRole('radio', { name: 'Casa' })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: 'Ahorro' }))
    await userEvent.clear(screen.getByLabelText('Nombre'))
    await userEvent.type(screen.getByLabelText('Nombre'), 'Hogar')
    await click('Guardar')
    expect(api.updateBoard).toHaveBeenCalledWith(2, 'Hogar', 'savings')
    await click('Cerrar')
    expect(await listed('Hogar')).toBeInTheDocument()
  })

  it('deletes the board on screen only after its name is typed, and opens another', async () => {
    // Like the server, which no longer lists a deleted board when the boards are read again.
    vi.mocked(api.deleteBoard).mockImplementation(async () => { vi.mocked(api.listBoards).mockResolvedValue([BOARDS[0]]) })
    setup('/tableros/2')
    await manage()
    await click('Eliminar Casa')
    expect(screen.getByRole('button', { name: 'Eliminar tablero' })).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Escribe Casa para confirmar'), 'Casa')
    await click('Eliminar tablero')
    expect(api.deleteBoard).toHaveBeenCalledWith(2)
    expect(await shows('/tableros/1')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: /^Tablero:/ })).toBeInTheDocument())
    await click('Cerrar')
    expect(await listed('Casa')).not.toBeInTheDocument()
  })

  it('does not offer to delete the only board, and closes', async () => {
    vi.mocked(api.listBoards).mockResolvedValue([BOARDS[0]])
    setup()
    await manage()
    expect(screen.queryByRole('button', { name: 'Eliminar Personal' })).not.toBeInTheDocument()
    await click('Editar Personal')
    await click('Cancelar')
    await click('Cerrar')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('BoardLayout: the board dropdown', () => {
  it('closes with Esc or a click elsewhere', async () => {
    setup()
    const button = await screen.findByRole('button', { name: 'Tablero: Personal' })
    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    await userEvent.keyboard('a')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    await userEvent.keyboard('{Escape}')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveFocus()
    await userEvent.click(button)
    await userEvent.click(screen.getByText('en /tableros/1'))
    expect(screen.queryByRole('navigation', { name: 'Tableros' })).not.toBeInTheDocument()
  })
})
