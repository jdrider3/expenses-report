import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'
import { api, type Board } from '../api'
import { useAuth } from '../auth'
import { ReadOnlyContext } from '../ui/readOnly'
import { btn } from '../ui/styles'
import { TourProvider } from '../ui/tour'
import { errorMessage } from '../util'
import AppShell from './AppShell'
import { BoardSelector } from './BoardSelector'
import { BoardsDialog } from './BoardsDialog'

// The board last opened in this browser, to come back to it. Only a convenience: the address decides what is shown.
const LAST_BOARD = 'finanzas.board'
const PAGES = ['/plantillas', '/deudas']
const NO_ACCESS = 'Ya no tienes acceso a ese tablero.'

// The part of an address after the board that still makes sense in another board: ids of months and debts do not.
const pageOf = (path: string) => PAGES.find((p) => path === p || path.startsWith(`${p}/`)) ?? ''

export default function BoardLayout() {
  const { boardId } = useParams()
  const { pathname } = useLocation()
  const nav = useNavigate()
  const { user } = useAuth()
  const [boards, setBoards] = useState<Board[] | null>(null)
  const [error, setError] = useState('')
  const [managing, setManaging] = useState(false)
  const [notice, setNotice] = useState('')
  const board = boards?.find((b) => String(b.id) === boardId)
  // The address the app was opened with, which may be a bookmark of a board that is no longer theirs.
  const [openedWith] = useState(boardId)

  const show = useCallback((next: Board[], asked: string | undefined) => {
    if (asked && !next.some((b) => String(b.id) === asked)) setNotice(NO_ACCESS)
    setBoards(next)
  }, [])
  const load = useCallback(() => {
    setError('')
    return api.listBoards().then((next) => show(next, openedWith)).catch((e) => setError(errorMessage(e)))
  }, [show, openedWith])
  useEffect(() => { load() }, [load])
  // Reads the boards again, keeping the screen. A failure is left alone: the page's own requests report themselves.
  const refresh = useCallback(() => {
    api.listBoards().then((next) => show(next, boardId)).catch(() => {})
  }, [show, boardId])
  // A refused request may mean the owner removed or reduced the access.
  useEffect(() => api.onBoardDenied(refresh), [refresh])
  // More access refuses nothing, so moving around the app also reads them again.
  const seen = useRef(pathname)
  useEffect(() => {
    if (seen.current === pathname) return
    seen.current = pathname
    refresh()
  }, [pathname, refresh])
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
      <AppShell selector={(
        <>
          <BoardSelector boards={boards} current={board} hrefOf={hrefOf} onManage={() => setManaging(true)} />
          {board.access === 'view' && <span className="rounded-full bg-muted-container px-2 py-0.5 text-xs font-medium text-muted">Solo lectura</span>}
        </>
      )}>
        {notice && (
          <div role="status" className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-2xl bg-warn-container px-4 py-3 text-warn">
            <span>{notice}</span>
            <button type="button" className={btn.tonal} onClick={() => setNotice('')}>Entendido</button>
          </div>
        )}
        {/* The key makes every page start over in another board, or with another access, instead of keeping what it had. */}
        {/* The first-run guide is for the boards a user owns. */}
        <TourProvider eligible={board.access === 'owner' && user?.role === 'user'}>
          <ReadOnlyContext.Provider value={board.access === 'view'}>
            <Fragment key={`${board.id}-${board.access}`}><Outlet /></Fragment>
          </ReadOnlyContext.Provider>
        </TourProvider>
      </AppShell>
      {managing && (
        <BoardsDialog
          boards={boards}
          onClose={() => setManaging(false)}
          onCreated={(b) => { setBoards([...boards, b]); setManaging(false); nav(`/tableros/${b.id}`) }}
          onUpdated={(b) => setBoards(boards.map((x) => (x.id === b.id ? b : x)))}
          // Deleting the board on screen leaves its address, and the redirect above picks another.
          onDeleted={(id) => setBoards(boards.filter((x) => x.id !== id))}
          // Leaving works like deleting here: the board is gone from the list.
          onLeft={(id) => setBoards(boards.filter((x) => x.id !== id))}
        />
      )}
    </>
  )
}
