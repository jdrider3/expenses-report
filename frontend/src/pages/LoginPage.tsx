import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, ApiError, type AuthConfig } from '../api'
import { useAuth } from '../auth'
import { throttleMessage } from '../authMessages'
import { btn, field } from '../ui/styles'
import GoogleSignInButton from '../components/GoogleSignInButton'
import SignupForm, { SIGNUP_FULL } from '../components/SignupForm'
import { useBusy } from '../ui/useBusy'

// The server sends the browser back with ?google=failed whatever the reason, so this does not reveal who has an account.
const GOOGLE_FAILED = 'No se pudo iniciar sesión con Google. Inténtalo de nuevo o usa tu usuario y contraseña.'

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
  // What to offer comes from the server; if it cannot say, the password form is all there is.
  const [config, setConfig] = useState<AuthConfig | null>(null)
  const [creating, setCreating] = useState(false)
  useEffect(() => {
    let alive = true
    api.authConfig().then((c) => { if (alive) setConfig(c) }, () => {})
    return () => { alive = false }
  }, [])
  const google = config?.google ?? false
  const signup = config?.signup ?? 'off'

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
  const link = 'font-medium text-primary hover:underline'
  return (
    <main className="mx-auto max-w-sm space-y-4 p-6">
      <p className="text-lg font-medium text-primary">Finanzas</p>
      <section className="rounded-3xl bg-white/80 p-6">
        <h1 className="mb-4 text-2xl font-medium">{creating ? 'Crear cuenta' : 'Iniciar sesión'}</h1>
        {!creating && message && <p role="alert" className="mb-4 rounded-2xl bg-neg/10 px-4 py-3 text-neg">{message}</p>}
        {google && (
          <>
            <GoogleSignInButton />
            <p className="mt-2 text-center text-xs text-zinc-500">
              {signup === 'open' ? 'Si no tienes cuenta, se crea al entrar.' : signup === 'full' ? 'Solo para cuentas existentes.' : 'Solo para cuentas autorizadas.'}
            </p>
            <div className="my-4 flex items-center gap-3 text-xs text-zinc-400">
              <span className="h-px flex-1 bg-zinc-300" />o con tu usuario<span className="h-px flex-1 bg-zinc-300" />
            </div>
          </>
        )}
        {creating ? <SignupForm /> : <form onSubmit={submit} className="space-y-4">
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
        </form>}
        {signup === 'open' && (
          <p className="mt-4 text-center text-sm text-zinc-500">
            {creating ? '¿Ya tienes cuenta? ' : '¿No tienes cuenta? '}
            <button type="button" className={link} onClick={() => { setCreating(!creating); setError('') }}>
              {creating ? 'Inicia sesión' : 'Crea una'}
            </button>
          </p>
        )}
        {signup === 'full' && <p className="mt-4 text-center text-sm text-zinc-500">{SIGNUP_FULL}</p>}
      </section>
    </main>
  )
}
