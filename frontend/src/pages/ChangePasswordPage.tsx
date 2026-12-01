import { useId, useState } from 'react'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { MIN_PASSWORD_LENGTH, throttleMessage } from '../authMessages'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'

// Same rules as the server, checked first so a typo does not cost an attempt against the rate limit.
function problem(current: string, next: string, repeat: string): string {
  if ([...next].length < MIN_PASSWORD_LENGTH) return `La contraseña nueva debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`
  if (next !== repeat) return 'Las contraseñas nuevas no coinciden.'
  if (next === current) return 'La contraseña nueva debe ser distinta de la actual.'
  return ''
}

function reason(err: unknown): string {
  const throttled = throttleMessage(err)
  if (throttled) return throttled
  if (err instanceof ApiError && err.message) return err.message
  return 'No se pudo cambiar la contraseña. Inténtalo de nuevo.'
}

export default function ChangePasswordPage() {
  const { changePassword, logout } = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const nextId = useId()
  const hintId = useId()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const invalid = problem(current, next, repeat)
    setError(invalid)
    if (invalid) return
    return run(async () => {
      try {
        await changePassword(current, next)
      } catch (err) {
        setError(reason(err))
      }
    })
  }

  return (
    <main className="mx-auto max-w-sm space-y-4 p-6">
      <p className="text-lg font-medium text-primary">Finanzas</p>
      <section className="rounded-3xl bg-white/80 p-6">
        <h1 className="mb-2 text-2xl font-medium">Cambia tu contraseña</h1>
        <p className="mb-4 text-zinc-600">Debes elegir una contraseña propia antes de continuar.</p>
        {error && <p role="alert" className="mb-4 rounded-2xl bg-neg/10 px-4 py-3 text-neg">{error}</p>}
        <form onSubmit={submit} className="space-y-4">
          <label className="flex flex-col gap-1 text-xs text-zinc-500">
            Contraseña actual
            <input type="password" className={`${field} text-sm text-zinc-900`} autoComplete="current-password" required
              value={current} onChange={(e) => setCurrent(e.target.value)} />
          </label>
          <div className="flex flex-col gap-1 text-xs text-zinc-500">
            <label htmlFor={nextId}>Contraseña nueva</label>
            <input id={nextId} type="password" className={`${field} text-sm text-zinc-900`} autoComplete="new-password" required
              aria-describedby={hintId} value={next} onChange={(e) => setNext(e.target.value)} />
            <span id={hintId}>Mínimo {MIN_PASSWORD_LENGTH} caracteres</span>
          </div>
          <label className="flex flex-col gap-1 text-xs text-zinc-500">
            Repite la contraseña nueva
            <input type="password" className={`${field} text-sm text-zinc-900`} autoComplete="new-password" required
              value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          </label>
          <button type="submit" className={`${btn.filled} w-full`} disabled={busy}>Cambiar contraseña</button>
        </form>
        <button type="button" className="mt-4 w-full text-center text-primary hover:underline" onClick={() => logout()}>Cerrar sesión</button>
      </section>
    </main>
  )
}
