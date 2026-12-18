import { useId, useState } from 'react'
import { Modal, modalCancel } from '../ui/Modal'
import { field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { errorMessage } from '../util'

interface Props {
  username: string
  /** Deletes the account. The page closes the dialog when this resolves; a rejection is shown here. */
  onConfirm: () => Promise<void>
  onClose: () => void
}

// Deleting an account removes all its data for good, so a click is not enough: the username has to be typed.
export function DeleteUserDialog({ username, onConfirm, onClose }: Props) {
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const inputId = useId()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (typed !== username) return
    setError('')
    return run(async () => {
      try {
        await onConfirm()
      } catch (err) {
        setError(errorMessage(err))
      }
    })
  }

  return (
    <Modal title="Eliminar usuario" onClose={onClose}>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <p className="text-zinc-600">
          Se eliminará la cuenta de {username} y todos sus datos (meses, gastos, ingresos y Plan Mensual). Sus tableros también desaparecerán para las personas con quienes los comparte. No se puede deshacer.
        </p>
        <label htmlFor={inputId} className="text-sm font-medium text-zinc-600">Escribe {username} para confirmar</label>
        <input id={inputId} className={field} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
        {error && <p role="alert" className="text-sm text-neg">{error}</p>}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className={modalCancel} onClick={onClose}>Cancelar</button>
          <button type="submit" disabled={busy || typed !== username}
            className="h-10 rounded-full bg-neg px-5 font-medium text-white hover:bg-neg/90 disabled:opacity-50">
            Eliminar usuario
          </button>
        </div>
      </form>
    </Modal>
  )
}
