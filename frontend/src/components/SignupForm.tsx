import { useState } from 'react'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { throttleMessage } from '../authMessages'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'

// The same rules the server enforces, checked here so mistakes are explained before anything is sent.
const USERNAME = /^[A-Za-z0-9._-]{1,64}$/
const MIN_PASSWORD = 12

export const SIGNUP_FULL = 'Ya no quedan cupos para cuentas nuevas.'

function reason(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'signup_full') return SIGNUP_FULL
    if (err.code === 'signup_limit') return 'Desde esta conexión ya se crearon varias cuentas. Inténtalo mañana.'
    if (err.status === 409) return 'Ese usuario ya existe. Elige otro.'
  }
  return throttleMessage(err) ?? 'No se pudo crear la cuenta. Inténtalo de nuevo.'
}

function problem(username: string, password: string, repeated: string): string {
  if (!USERNAME.test(username)) return 'El usuario solo puede tener letras, números, punto, guion y guion bajo (máximo 64).'
  if (password.length < MIN_PASSWORD) return `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`
  if (password !== repeated) return 'Las contraseñas no coinciden.'
  return ''
}

export default function SignupForm() {
  const { signup } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const name = username.trim()
    const invalid = problem(name, password, repeated)
    setError(invalid)
    if (invalid) return
    return run(async () => {
      try {
        await signup(name, password)
      } catch (err) {
        setError(reason(err))
      }
    })
  }

  const input = `${field} text-sm text-zinc-900`
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {error && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">{error}</p>}
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Usuario
        <input className={input} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Contraseña (mínimo {MIN_PASSWORD} caracteres)
        <input type="password" className={input} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-zinc-500">
        Repite la contraseña
        <input type="password" className={input} autoComplete="new-password" value={repeated} onChange={(e) => setRepeated(e.target.value)} />
      </label>
      <p className="text-xs text-zinc-500">Guarda tu contraseña: no hay recuperación por correo. Si la olvidas, pídele al administrador que la restablezca.</p>
      <button type="submit" className={`${btn.filled} w-full`} disabled={busy}>Crear cuenta</button>
    </form>
  )
}
