import { useRef, useState } from 'react'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { throttleMessage } from '../authMessages'
import { btn, field } from '../ui/styles'
import { useBusy } from '../ui/useBusy'

function reason(err: unknown): string {
  if (err instanceof ApiError && err.status === 401) return 'Usuario o contraseña incorrectos'
  return throttleMessage(err) ?? 'No se pudo iniciar sesión. Inténtalo de nuevo.'
}

export default function LoginPage() {
  const { login, notice } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const passwordRef = useRef<HTMLInputElement>(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    return run(async () => {
      try {
        await login(username.trim(), password)
      } catch (err) {
        setError(reason(err))
        // A failed guess should not linger in the field: start the next one from empty.
        setPassword('')
        passwordRef.current?.focus()
      }
    })
  }

  const message = error || notice
  return (
    <main className="mx-auto max-w-sm space-y-4 p-6">
      <p className="text-lg font-medium text-primary">Finanzas</p>
      <section className="rounded-3xl bg-white/80 p-6">
        <h1 className="mb-4 text-2xl font-medium">Iniciar sesión</h1>
        {message && <p role="alert" className="mb-4 rounded-2xl bg-neg/10 px-4 py-3 text-neg">{message}</p>}
        <form onSubmit={submit} className="space-y-4">
          <label className="flex flex-col gap-1 text-xs text-zinc-500">
            Usuario
            <input className={`${field} text-sm text-zinc-900`} autoComplete="username" required
              value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-xs text-zinc-500">
            Contraseña
            <input ref={passwordRef} type="password" className={`${field} text-sm text-zinc-900`} autoComplete="current-password" required
              value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button type="submit" className={`${btn.filled} w-full`} disabled={busy}>Entrar</button>
        </form>
      </section>
    </main>
  )
}
