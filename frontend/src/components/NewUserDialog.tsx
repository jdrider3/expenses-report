import { useState } from 'react'
import type { NewAccount, Role } from '../api'
import { Modal, modalCancel, modalLabel } from '../ui/Modal'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { errorMessage } from '../util'

interface Props {
  /** Google sign-in is on, so regular users get no password. */
  googleSignIn: boolean
  /** Creates the account. The page closes the dialog when this resolves; a rejection is shown here. */
  onSubmit: (account: NewAccount) => Promise<void>
  onClose: () => void
}

export function NewUserDialog({ googleSignIn, onSubmit, onClose }: Props) {
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('user')
  const [googleOnly, setGoogleOnly] = useState(false)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  // An administrator signs in with a password only and has no email, so the email and Google fields do not apply.
  const isAdmin = role === 'admin'
  const mustUseGoogle = googleSignIn && !isAdmin
  const withoutPassword = mustUseGoogle || googleOnly
  const changeRole = (next: Role) => {
    setRole(next)
    if (next === 'admin') { setEmail(''); setGoogleOnly(false) }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    return run(async () => {
      try {
        await onSubmit({ username: username.trim(), email: email.trim(), role, googleOnly: withoutPassword })
      } catch (err) {
        setError(errorMessage(err))
      }
    })
  }

  return (
    <Modal title="Nuevo usuario" onClose={onClose}>
      <form onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <label className={modalLabel}>
          Usuario
          <input required className={field} autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
        <label className={modalLabel}>
          Correo
          <input type="email" required={mustUseGoogle} className={field} autoComplete="off" disabled={isAdmin} value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className={modalLabel}>
          Rol
          <select className={field} value={role} onChange={(e) => changeRole(e.target.value as Role)}>
            <option value="user">Usuario</option>
            <option value="admin">Administrador</option>
          </select>
        </label>
        {!googleSignIn && (
          <label className="flex items-center gap-2 text-sm text-zinc-700">
            <input type="checkbox" disabled={isAdmin || email.trim() === ''} checked={googleOnly} onChange={(e) => setGoogleOnly(e.target.checked)} />
            Solo inicia sesión con Google
          </label>
        )}
        <p className="text-xs text-zinc-500">
          {withoutPassword
            ? 'No tendrá contraseña: entrará con la cuenta de Google de ese correo.'
            : 'Se generará una contraseña temporal que deberá cambiar al iniciar sesión.'}
        </p>
        {error && <p role="alert" className="text-sm text-neg">{error}</p>}
        <div className="mt-2 flex justify-end gap-2">
          <button type="button" className={modalCancel} onClick={onClose}>Cancelar</button>
          <button type="submit" disabled={busy} className={btn.filled}>Crear</button>
        </div>
      </form>
    </Modal>
  )
}
