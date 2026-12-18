import { useId, useState } from 'react'
import { api, type Board, type BoardIcon } from '../api'
import { BoardGlyph, IconPicker } from '../ui/boardIcons'
import { Modal, modalCancel, modalLabel } from '../ui/Modal'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { useIsPhone } from '../ui/useIsPhone'
import { errorMessage } from '../util'
import { SharePanel } from './SharePanel'

interface Props {
  boards: Board[]
  onCreated: (board: Board) => void
  onUpdated: (board: Board) => void
  onDeleted: (id: number) => void
  onLeft: (id: number) => void
  onClose: () => void
}

// What the dialog is doing besides listing the boards.
type Action = { kind: 'edit' | 'delete' | 'share' | 'leave'; board: Board } | null

// Creates, edits, shares and deletes boards, and leaves the ones shared by others. Deleting removes everything in the board, so its name has to be typed.
export function BoardsDialog({ boards, onCreated, onUpdated, onDeleted, onLeft, onClose }: Props) {
  const [action, setAction] = useState<Action>(null)
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [icon, setIcon] = useState<BoardIcon>('personal')
  const [editIcon, setEditIcon] = useState<BoardIcon>('personal')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const inputId = useId()
  const phone = useIsPhone()

  const start = (next: Action) => {
    setAction(next)
    setText(next?.kind === 'edit' ? next.board.name : '')
    if (next) setEditIcon(next.board.icon)
    setError('')
  }

  const send = (e: React.FormEvent, request: () => Promise<void>) => {
    e.preventDefault()
    setError('')
    return run(async () => {
      try {
        await request()
      } catch (err) {
        setError(errorMessage(err))
      }
    })
  }

  const alert = error && <p role="alert" className="text-sm text-neg">{error}</p>

  const own = boards.filter((b) => b.access === 'owner')
  const shared = boards.filter((b) => b.access !== 'owner')

  if (action?.kind === 'share') {
    return (
      <Modal full title={`Compartir ${action.board.name}`} onClose={onClose}>
        <SharePanel board={action.board.id} onBack={() => start(null)} />
      </Modal>
    )
  }

  if (action?.kind === 'leave') {
    const { board } = action
    return (
      <Modal full title="Salir del tablero" onClose={onClose}>
        <form className="mt-4 flex flex-col gap-3" onSubmit={(e) => send(e, async () => {
          await api.leaveBoard(board.id)
          onLeft(board.id)
          start(null)
        })}>
          <p className="text-zinc-600">Dejarás de ver {board.name}. Para volver, tendrán que compartirlo contigo otra vez.</p>
          {alert}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className={modalCancel} onClick={() => start(null)}>Cancelar</button>
            <button type="submit" disabled={busy} className={btn.filled}>Salir del tablero</button>
          </div>
        </form>
      </Modal>
    )
  }

  if (action) {
    const { kind, board } = action
    const deleting = kind === 'delete'
    return (
      <Modal full title={deleting ? 'Eliminar tablero' : 'Editar tablero'} onClose={onClose}>
        <form
          className="mt-4 flex flex-col gap-3"
          onSubmit={(e) => send(e, async () => {
            if (deleting) {
              await api.deleteBoard(board.id)
              onDeleted(board.id)
            } else {
              onUpdated(await api.updateBoard(board.id, text.trim(), editIcon))
            }
            start(null)
          })}
        >
          {deleting && (
            <p className="text-zinc-600">
              Se eliminará {board.name} con todos sus meses, deudas y Plan Mensual. No se puede deshacer.
            </p>
          )}
          <label htmlFor={inputId} className={modalLabel}>{deleting ? `Escribe ${board.name} para confirmar` : 'Nombre'}</label>
          <input id={inputId} className={field} autoComplete="off" maxLength={60} value={text} onChange={(e) => setText(e.target.value)} />
          {!deleting && <IconPicker value={editIcon} onChange={setEditIcon} />}
          {alert}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className={modalCancel} onClick={() => start(null)}>Cancelar</button>
            <button
              type="submit"
              disabled={busy || (deleting ? text !== board.name : !text.trim())}
              className={deleting ? 'h-10 rounded-full bg-neg px-5 font-medium text-white hover:bg-neg/90 disabled:opacity-50' : btn.filled}
            >
              {deleting ? 'Eliminar tablero' : 'Guardar'}
            </button>
          </div>
        </form>
      </Modal>
    )
  }

  return (
    <Modal full title="Tableros" onClose={onClose}>
      <p className="mt-2 text-sm text-zinc-500">Cada tablero tiene sus propios meses, deudas y Plan Mensual.</p>
      <ul className="mt-3 space-y-1">
        {own.map((b) => (
          <li key={b.id} className="flex items-center gap-2 rounded-full bg-primary-container/40 py-1.5 pr-2 pl-2 max-md:flex-wrap max-md:justify-end max-md:rounded-2xl">
            <BoardGlyph icon={b.icon} />
            <span className="min-w-0 flex-1 truncate font-medium max-md:basis-3/4">{b.name}</span>
            <button type="button" className={`${btn.tonal} max-md:min-h-11`} aria-label={`Compartir ${b.name}`} onClick={() => start({ kind: 'share', board: b })}>Compartir</button>
            <button type="button" className={`${btn.tonal} max-md:min-h-11`} aria-label={`Editar ${b.name}`} onClick={() => start({ kind: 'edit', board: b })}>Editar</button>
            {own.length > 1 && (
              <button type="button" className={`${btn.danger} max-md:min-h-11`} aria-label={`Eliminar ${b.name}`} onClick={() => start({ kind: 'delete', board: b })}>Eliminar</button>
            )}
          </li>
        ))}
      </ul>
      {shared.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-medium text-zinc-600">Compartidos conmigo</h3>
          <ul className="mt-2 space-y-1">
            {shared.map((b) => (
              <li key={b.id} className="flex items-center gap-2 rounded-full bg-muted-container/60 py-1.5 pr-2 pl-2">
                <BoardGlyph icon={b.icon} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{b.name}</span>
                  <span className="block truncate text-xs text-zinc-500">{b.owner}</span>
                </span>
                <button type="button" className={`${btn.danger} max-md:min-h-11`} aria-label={`Salir de ${b.name}`} onClick={() => start({ kind: 'leave', board: b })}>Salir</button>
              </li>
            ))}
          </ul>
        </>
      )}
      <form className="mt-4 flex flex-col gap-3" onSubmit={(e) => send(e, async () => onCreated(await api.createBoard(name.trim(), icon)))}>
        <label htmlFor={inputId} className={modalLabel}>Nuevo tablero</label>
        <div className="flex gap-2">
          <input id={inputId} className={`${field} min-w-0 flex-1`} placeholder="Casa" autoComplete="off" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" disabled={busy || !name.trim()} className={btn.filled}>Crear</button>
        </div>
        <IconPicker value={icon} onChange={setIcon} />
        {alert}
        {!phone && <button type="button" className={`${modalCancel} self-end`} onClick={onClose}>Cerrar</button>}
      </form>
    </Modal>
  )
}
