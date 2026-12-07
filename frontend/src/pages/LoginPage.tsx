import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, ApiError, type AuthConfig } from '../api'
import { useAuth } from '../auth'
import { throttleMessage } from '../authMessages'
import { btn, field } from '../ui/styles'
import GoogleSignInButton from '../components/GoogleSignInButton'
import { useBusy } from '../ui/useBusy'

// The server sends the browser back with ?google=failed whatever the reason, so this does not reveal who has an account.
const GOOGLE_FAILED = 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.'
const SIGNUP_FULL = 'Ya no quedan cupos para cuentas nuevas.'

const NOTES = {
  off: 'Solo para cuentas autorizadas.',
  open: 'Si no tienes cuenta, se crea al entrar. ¿No tienes Gmail? Puedes crear una cuenta de Google con tu correo actual.',
  full: 'Ya no quedan cupos: solo entran las cuentas existentes.',
}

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
  const [params] = useSearchParams()
  const googleResult = params.get('google')
  // What to offer comes from the server: undefined while asking, null if it cannot say (then the password form is all
  // there is). With Google on, the password form is only for the administrator, so it starts out of the way.
  const [config, setConfig] = useState<AuthConfig | null | undefined>(undefined)
  const [adminForm, setAdminForm] = useState(false)
  useEffect(() => {
    let alive = true
    api.authConfig().then((c) => { if (alive) setConfig(c) }, () => { if (alive) setConfig(null) })
    return () => { alive = false }
  }, [])
  const google = config?.google ?? false
  const passwordForm = config !== undefined && (!google || adminForm)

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

  const googleMessage = googleResult === 'failed' ? GOOGLE_FAILED : googleResult === 'full' ? SIGNUP_FULL : ''
  const message = error || googleMessage || notice
  return (
    <main className="mx-auto max-w-sm space-y-4 p-6">
      <p className="text-lg font-medium text-primary">Finanzas</p>
      <section className="rounded-3xl bg-white/80 p-6">
        <h1 className="mb-4 text-2xl font-medium">Iniciar sesión</h1>
        {message && <p role="alert" className="mb-4 rounded-2xl bg-neg/10 px-4 py-3 text-neg">{message}</p>}
        {config && google && (
          <>
            <GoogleSignInButton />
            <p className="mt-2 text-center text-xs text-zinc-500">{NOTES[config.signup]}</p>
          </>
        )}
        {google && !adminForm && (
          <p className="mt-4 text-center">
            <button type="button" className="text-xs text-zinc-500 hover:underline" onClick={() => setAdminForm(true)}>
              Acceso de administrador
            </button>
          </p>
        )}
        {google && adminForm && (
          <div className="my-4 flex items-center gap-3 text-xs text-zinc-400">
            <span className="h-px flex-1 bg-zinc-300" />administrador<span className="h-px flex-1 bg-zinc-300" />
          </div>
        )}
        {passwordForm && (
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
        )}
      </section>
    </main>
  )
}
