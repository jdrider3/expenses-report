import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type Board } from '../api'
import { stubScreen } from '../test/screen'
import { useReadOnly } from '../ui/readOnly'
import BoardLayout from './BoardLayout'

vi.mock('../auth', () => ({ useAuth: () => ({ user: { username: 'ana' }, logout: vi.fn() }) }))
vi.mock('../api', () => ({
  api: {
    listBoards: vi.fn(), leaveBoard: vi.fn(), listShares: vi.fn(), saveShare: vi.fn(), removeShare: vi.fn(),
    authConfig: vi.fn(), onBoardDenied: vi.fn(), notificationCount: vi.fn().mockResolvedValue({ unread: 0 }),
  },
}))

const MINE: Board = { id: 1, name: 'Personal', icon: 'personal', access: 'owner' }
const THEIRS: Board = { id: 2, name: 'Casa', icon: 'home', access: 'view', owner: 'luis@example.com' }
const SHARE = { id: 7, email: 'luis@example.com', mode: 'view' as const }
let denied: () => void

function Page() {
  const readOnly = useReadOnly()
  return <p>en {useLocation().pathname} {readOnly ? 'sin cambios' : 'con cambios'}</p>
}

const setup = (path = '/tableros/1') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/tableros/:boardId" element={<BoardLayout />}>
          <Route index element={<Page />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const manage = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /^Tablero:/ }))
  await click('Administrar tableros')
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.mocked(api.listBoards).mockResolvedValue([MINE, THEIRS])
  vi.mocked(api.onBoardDenied).mockImplementation((listener) => { denied = listener; return () => {} })
  vi.mocked(api.listShares).mockResolvedValue([SHARE])
  vi.mocked(api.authConfig).mockResolvedValue({ password: true, google: true, microsoft: false, signup: 'off' })
  vi.mocked(api.saveShare).mockResolvedValue(SHARE)
})

describe('boards shared with me', () => {
  it('are listed apart, with their owner and mode', async () => {
    setup()
    await userEvent.click(await screen.findByRole('button', { name: /^Tablero:/ }))
    const shared = screen.getByRole('list', { name: 'Compartidos conmigo' })
    expect(within(shared).getByRole('link')).toHaveTextContent('Casaluis@example.com · Solo lectura')
  })

  it('are marked and read only when shared for viewing', async () => {
    setup('/tableros/2')
    expect(await screen.findByText('en /tableros/2 sin cambios')).toBeInTheDocument()
    expect(screen.getByText('Solo lectura')).toBeInTheDocument()
  })

  it('can be left, and cannot be edited, shared or deleted', async () => {
    vi.mocked(api.leaveBoard).mockResolvedValue(undefined)
    setup('/tableros/2')
    await manage()
    expect(screen.queryByRole('button', { name: 'Compartir Casa' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar Casa' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar Personal' })).not.toBeInTheDocument()
    await click('Salir de Casa')
    await click('Salir del tablero')
    expect(api.leaveBoard).toHaveBeenCalledWith(2)
    expect(await screen.findByText('en /tableros/1 con cambios')).toBeInTheDocument()
  })

  it('send you to your own board with a message once the access is removed', async () => {
    setup('/tableros/2')
    await screen.findByText('en /tableros/2 sin cambios')
    vi.mocked(api.listBoards).mockResolvedValue([MINE])
    await act(async () => denied())
    expect(await screen.findByText('en /tableros/1 con cambios')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Ya no tienes acceso')
    await click('Entendido')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('sharing my board', () => {
  const open = async () => {
    setup()
    await manage()
    await click('Compartir Personal')
  }

  it('adds, changes and removes people', async () => {
    vi.mocked(api.removeShare).mockResolvedValue(undefined)
    await open()
    await userEvent.type(await screen.findByLabelText('Correo'), ' eva@example.com ')
    await userEvent.selectOptions(screen.getByLabelText('Permiso'), 'edit')
    await click('Compartir')
    expect(api.saveShare).toHaveBeenLastCalledWith(1, 'eva@example.com', 'edit')
    await userEvent.selectOptions(screen.getByLabelText('Permiso de luis@example.com'), 'edit')
    expect(api.saveShare).toHaveBeenLastCalledWith(1, 'luis@example.com', 'edit')
    await click('Quitar a luis@example.com')
    expect(api.removeShare).toHaveBeenCalledWith(1, 7)
    await click('Volver')
    expect(screen.getByLabelText('Nuevo tablero')).toBeInTheDocument()
  })

  it('shows why it could not share', async () => {
    vi.mocked(api.saveShare).mockRejectedValue(new Error('máximo 10 personas'))
    await open()
    await userEvent.type(await screen.findByLabelText('Correo'), 'eva@example.com')
    await click('Compartir')
    expect(await screen.findByRole('alert')).toHaveTextContent('máximo 10 personas')
  })

  it('asks for a username without Google or Microsoft', async () => {
    vi.mocked(api.authConfig).mockResolvedValue({ password: true, google: false, microsoft: false, signup: 'off' })
    vi.mocked(api.listShares).mockResolvedValue([])
    await open()
    expect(await screen.findByLabelText('Usuario')).toBeInTheDocument()
    expect(screen.getByText('Aún no lo has compartido.')).toBeInTheDocument()
  })
})

describe('access that changed since the boards were read', () => {
  it('says so when the app is opened on a board that is no longer theirs', async () => {
    vi.mocked(api.listBoards).mockResolvedValue([MINE])
    setup('/tableros/2')
    expect(await screen.findByText('en /tableros/1 con cambios')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Ya no tienes acceso')
  })

  it('is picked up on moving to another page', async () => {
    setup('/tableros/1')
    await screen.findByText('en /tableros/1 con cambios')
    vi.mocked(api.listBoards).mockResolvedValue([MINE, { ...THEIRS, access: 'edit' }])
    await userEvent.click(screen.getByRole('button', { name: /^Tablero:/ }))
    await userEvent.click(screen.getByRole('link', { name: /Casa/ }))
    expect(await screen.findByText('en /tableros/2 con cambios')).toBeInTheDocument()
    expect(screen.queryByText('Solo lectura')).not.toBeInTheDocument()
  })
})

describe('the boards on a phone', () => {
  beforeEach(() => { stubScreen(true) })
  afterEach(() => vi.unstubAllGlobals())

  it('have one close button, at the top', async () => {
    setup()
    await manage()
    const dialog = screen.getByRole('dialog', { name: 'Tableros' })
    expect(within(dialog).getAllByRole('button', { name: 'Cerrar' })).toHaveLength(1)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
