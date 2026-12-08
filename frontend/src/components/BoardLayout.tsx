import { Fragment, useCallback, useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api, type Board } from '../api'
import { btn } from '../ui/styles'
import { errorMessage } from '../util'
import AppShell from './AppShell'
import { BoardSelector } from './BoardSelector'
import { BoardsDialog } from './BoardsDialog'

// The board last opened in this browser, to come back to it. Only a convenience: the address decides what is shown.
const LAST_BOARD = 'finanzas.board'
const PAGES = ['/plantillas', '/deudas']

// The part of an address after the board that still makes sense in another board: ids of months and debts do not.
const pageOf = (path: string) => PAGES.find((p) => path === p || path.startsWith(`${p}/`)) ?? ''

export default function BoardLayout() {
  const { boardId } = useParams()
  const { pathname } = useLocation()
  const nav = useNavigate()
  const [boards, setBoards] = useState<Board[] | null>(null)
  const [error, setError] = useState('')
  const [managing, setManaging] = useState(false)
  const board = boards?.find((b) => String(b.id) === boardId)

  const load = useCallback(() => {
    setError('')
    return api.listBoards().then(setBoards).catch((e) => setError(errorMessage(e)))
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (board) localStorage.setItem(LAST_BOARD, String(board.id)) }, [board])

  if (error) {
    return (
      <AppShell>
        <main className="mx-auto max-w-3xl space-y-3 p-4 sm:p-6">
          <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>
          <button type="button" className={btn.filled} onClick={load}>Reintentar</button>
        </main>
      </AppShell>
    )
  }
  if (!boards) return <AppShell><p className="p-6 text-zinc-500">Cargando…</p></AppShell>

  if (!board) {
    const last = localStorage.getItem(LAST_BOARD)
    const target = boards.find((b) => String(b.id) === last) ?? boards[0]
    // A board that is gone (or never was theirs) falls back to the start of another one.
    const page = boardId ? '' : pageOf(pathname)
    return <Navigate to={`/tableros/${target.id}${page}`} replace />
  }

  // Where choosing a board leads: the same section there.
  const hrefOf = (id: number) => `/tableros/${id}${pageOf(pathname.replace(/^\/tableros\/\d+/, ''))}`

  return (
    <>
      <AppShell selector={<BoardSelector boards={boards} current={board} hrefOf={hrefOf} onManage={() => setManaging(true)} />}>
        {/* The key makes every page start over in another board instead of keeping what it had loaded. */}
        <Fragment key={board.id}><Outlet /></Fragment>
      </AppShell>
      {managing && (
        <BoardsDialog
          boards={boards}
          onClose={() => setManaging(false)}
          onCreated={(b) => { setBoards([...boards, b]); setManaging(false); nav(`/tableros/${b.id}`) }}
          onUpdated={(b) => setBoards(boards.map((x) => (x.id === b.id ? b : x)))}
          // Deleting the board on screen leaves its address, and the redirect above picks another.
          onDeleted={(id) => setBoards(boards.filter((x) => x.id !== id))}
        />
      )}
    </>
  )
}
