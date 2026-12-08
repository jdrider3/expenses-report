import { useId, useState } from 'react'
import { api, type Board, type BoardIcon } from '../api'
import { BoardGlyph, IconPicker } from '../ui/boardIcons'
import { Modal, modalCancel, modalLabel } from '../ui/Modal'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { errorMessage } from '../util'

interface Props {
  boards: Board[]
  onCreated: (board: Board) => void
  onUpdated: (board: Board) => void
  onDeleted: (id: number) => void
  onClose: () => void
}

// What the dialog is doing besides listing the boards.
type Action = { kind: 'edit' | 'delete'; board: Board } | null

// Creates, edits and deletes boards. Deleting removes everything in the board, so its name has to be typed.
export function BoardsDialog({ boards, onCreated, onUpdated, onDeleted, onClose }: Props) {
  const [action, setAction] = useState<Action>(null)
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [icon, setIcon] = useState<BoardIcon>('personal')
  const [editIcon, setEditIcon] = useState<BoardIcon>('personal')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const inputId = useId()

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

  if (action) {
    const { kind, board } = action
    const deleting = kind === 'delete'
    return (
      <Modal title={deleting ? 'Eliminar tablero' : 'Editar tablero'} onClose={onClose}>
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
              Se eliminará {board.name} con todos sus meses, plantillas y deudas. No se puede deshacer.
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
    <Modal title="Tableros" onClose={onClose}>
      <p className="mt-2 text-sm text-zinc-500">Cada tablero tiene sus propios meses, plantillas y deudas.</p>
      <ul className="mt-3 space-y-1">
        {boards.map((b) => (
          <li key={b.id} className="flex items-center gap-2 rounded-full bg-primary-container/40 py-1.5 pr-2 pl-2">
            <BoardGlyph icon={b.icon} />
            <span className="min-w-0 flex-1 truncate font-medium">{b.name}</span>
            <button type="button" className={btn.tonal} aria-label={`Editar ${b.name}`} onClick={() => start({ kind: 'edit', board: b })}>Editar</button>
            {boards.length > 1 && (
              <button type="button" className={btn.danger} aria-label={`Eliminar ${b.name}`} onClick={() => start({ kind: 'delete', board: b })}>Eliminar</button>
            )}
          </li>
        ))}
      </ul>
      <form className="mt-4 flex flex-col gap-3" onSubmit={(e) => send(e, async () => onCreated(await api.createBoard(name.trim(), icon)))}>
        <label htmlFor={inputId} className={modalLabel}>Nuevo tablero</label>
        <div className="flex gap-2">
          <input id={inputId} className={`${field} min-w-0 flex-1`} placeholder="Casa" autoComplete="off" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" disabled={busy || !name.trim()} className={btn.filled}>Crear</button>
        </div>
        <IconPicker value={icon} onChange={setIcon} />
        {alert}
        <button type="button" className={`${modalCancel} self-end`} onClick={onClose}>Cerrar</button>
      </form>
    </Modal>
  )
}
