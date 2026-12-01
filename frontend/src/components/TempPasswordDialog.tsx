import { useState } from 'react'
import { Modal } from '../ui/Modal'
import { btn } from '../ui/styles'

interface Props { username: string; password: string; onClose: () => void }

// Shows a temporary password once. It cannot be read again (only its hash is stored), so Esc does not close it:
// the admin has to press Listo, after copying it.
export function TempPasswordDialog({ username, password, onClose }: Props) {
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle')

  const copyIt = async () => {
    try {
      await navigator.clipboard.writeText(password)
      setCopy('done')
    } catch {
      setCopy('failed')
    }
  }

  return (
    <Modal title="Contraseña temporal" onClose={onClose} dismissable={false}>
      <p className="mt-3 text-zinc-600">
        Entrégale esta contraseña a {username}. Solo se muestra esta vez; deberá cambiarla al iniciar sesión.
      </p>
      <p className="mt-4 select-all break-all rounded-2xl bg-primary-container/60 px-4 py-3 font-mono text-base text-zinc-900">{password}</p>
      <div className="mt-2 min-h-5 text-sm" role="status">
        {copy === 'done' && <span className="text-ok">Copiada</span>}
        {copy === 'failed' && <span className="text-neg">No se pudo copiar; cópiala a mano.</span>}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="h-10 rounded-full px-5 font-medium text-primary hover:bg-primary-container" onClick={copyIt}>Copiar</button>
        <button type="button" className={btn.filled} onClick={onClose}>Listo</button>
      </div>
    </Modal>
  )
}
