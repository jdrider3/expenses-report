import { useEffect, useId, useState } from 'react'
import { api, type Share, type ShareMode } from '../api'
import { ACCESS_LABEL } from '../ui/access'
import { modalCancel, modalLabel } from '../ui/Modal'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'
import { errorMessage } from '../util'

const MODES: ShareMode[] = ['view', 'edit']
const options = MODES.map((m) => <option key={m} value={m}>{ACCESS_LABEL[m]}</option>)

// Who a board is shared with. The list shows only what the owner typed: by design the app never says whether an
// account with that email exists.
export function SharePanel({ board, onBack }: { board: number; onBack: () => void }) {
  const [shares, setShares] = useState<Share[] | null>(null)
  // Without Google or Microsoft login people are named by username.
  const [byUsername, setByUsername] = useState(false)
  const [who, setWho] = useState('')
  const [mode, setMode] = useState<ShareMode>('view')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const inputId = useId()

  useEffect(() => {
    Promise.all([api.listShares(board), api.authConfig()])
      .then(([list, config]) => { setByUsername(!config.google && !config.microsoft); setShares(list) })
      .catch((e) => setError(errorMessage(e)))
  }, [board])

  const change = (request: () => Promise<unknown>) => {
    setError('')
    return run(async () => {
      try {
        await request()
        setShares(await api.listShares(board))
      } catch (e) {
        setError(errorMessage(e))
      }
    })
  }

  const label = byUsername ? 'Usuario' : 'Correo'

  return (
    <div className="mt-4 flex flex-col gap-3">
      {!shares && !error && <p className="text-zinc-500">Cargando…</p>}
      {shares && (
        <>
          <p className="text-sm text-zinc-500">
            Quien tenga una cuenta con ese {label.toLowerCase()} verá el tablero. No se envía ningún aviso, así que revisa que esté bien escrito.
          </p>
          {shares.length === 0 && <p className="text-sm">Aún no lo has compartido.</p>}
          <ul className="space-y-1">
            {shares.map((s) => (
              <li key={s.id} className="flex items-center gap-2 rounded-full bg-primary-container/40 py-1.5 pr-2 pl-4">
                <span className="min-w-0 flex-1 truncate">{s.email}</span>
                <select aria-label={`Permiso de ${s.email}`} className={field} value={s.mode} disabled={busy}
                  onChange={(e) => change(() => api.saveShare(board, s.email, e.target.value as ShareMode))}>
                  {options}
                </select>
                <button type="button" disabled={busy} className={btn.danger} aria-label={`Quitar a ${s.email}`}
                  onClick={() => change(() => api.removeShare(board, s.id))}>Quitar</button>
              </li>
            ))}
          </ul>
          <form className="flex flex-col gap-2" onSubmit={(e) => {
            e.preventDefault()
            return change(async () => { await api.saveShare(board, who.trim(), mode); setWho('') })
          }}>
            <label htmlFor={inputId} className={modalLabel}>{label}</label>
            <div className="flex flex-wrap gap-2">
              <input id={inputId} type={byUsername ? 'text' : 'email'} className={`${field} min-w-0 flex-1`} autoComplete="off"
                maxLength={254} value={who} onChange={(e) => setWho(e.target.value)} />
              <select aria-label="Permiso" className={field} value={mode} onChange={(e) => setMode(e.target.value as ShareMode)}>{options}</select>
              <button type="submit" disabled={busy || !who.trim()} className={btn.filled}>Compartir</button>
            </div>
          </form>
        </>
      )}
      {error && <p role="alert" className="text-sm text-neg">{error}</p>}
      <button type="button" className={`${modalCancel} self-end`} onClick={onBack}>Volver</button>
    </div>
  )
}
