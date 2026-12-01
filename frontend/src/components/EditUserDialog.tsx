import { useState } from 'react'
import type { Role, User } from '../api'
import { Modal, modalCancel, modalLabel } from '../ui/Modal'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { errorMessage } from '../util'

export interface UserChanges { role?: Role; email?: string }

interface Props {
  user: User
  /** Saves the changes. The page closes the dialog when this resolves; a rejection is shown here. */
  onSubmit: (changes: UserChanges) => Promise<void>
  onClose: () => void
}

export function EditUserDialog({ user, onSubmit, onClose }: Props) {
  const [role, setRole] = useState<Role>(user.role)
  const [email, setEmail] = useState(user.email ?? '')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  // An administrator has no email, so turning someone into one clears it.
  const isAdmin = role === 'admin'
  const effectiveEmail = isAdmin ? '' : email.trim()
  const changes: UserChanges = {
    ...(role !== user.role && { role }),
    ...(effectiveEmail !== (user.email ?? '') && { email: effectiveEmail }),
  }
  const changed = Object.keys(changes).length > 0

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    return run(async () => {
      try {
        await onSubmit(changes)
      } catch (err) {
        setError(errorMessage(err))
      }
    })
  }

  return (
    <Modal title={`Editar ${user.username}`} onClose={onClose}>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <label className={modalLabel}>
          Correo
          <input type="email" className={field} autoComplete="off" disabled={isAdmin} value={isAdmin ? '' : email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className={modalLabel}>
          Rol
          <select className={field} value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="user">Usuario</option>
            <option value="admin">Administrador</option>
          </select>
        </label>
        {error && <p role="alert" className="text-sm text-neg">{error}</p>}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className={modalCancel} onClick={onClose}>Cancelar</button>
          <button type="submit" disabled={busy || !changed} className={btn.filled}>Guardar</button>
        </div>
      </form>
    </Modal>
  )
}
