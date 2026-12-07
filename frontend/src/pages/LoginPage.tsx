import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, ApiError, type AuthConfig } from '../api'
import { useAuth } from '../auth'
import { throttleMessage } from '../authMessages'
import { btn, field } from '../ui/styles'
import GoogleSignInButton from '../components/GoogleSignInButton'
import Landing from '../components/Landing'
import MicrosoftSignInButton from '../components/MicrosoftSignInButton'
import { useBusy } from '../ui/useBusy'

// The server sends the browser back with ?google=failed or ?microsoft=failed whatever the reason, so this does not
// reveal who has an account.
const GOOGLE_FAILED = 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.'
const microsoftFailed = (google: boolean) =>
  `No se pudo iniciar sesión con Microsoft. Inténtalo de nuevo${google ? ' o entra con Google' : ''}.`
const SIGNUP_FULL = 'Ya no quedan cupos para cuentas nuevas.'

function note({ signup, google, microsoft }: AuthConfig): string {
  if (signup === 'off') return 'Solo para cuentas autorizadas.'
  if (signup === 'full') return 'Ya no quedan cupos: solo entran las cuentas existentes.'
  return [
    'Si no tienes cuenta, se crea al entrar.',
    microsoft && 'Con Microsoft sirven los correos de Outlook, Hotmail y Live.',
    google && '¿No tienes Gmail? Puedes crear una cuenta de Google con tu correo actual.',
  ].filter(Boolean).join(' ')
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
  const microsoftResult = params.get('microsoft')
  // What to offer comes from the server: undefined while asking, null if it cannot say (then the password form is all
  // there is). With Google or Microsoft on, the password form is only for the administrator, so it starts out of the way.
  const [config, setConfig] = useState<AuthConfig | null | undefined>(undefined)
  const [adminForm, setAdminForm] = useState(false)
  useEffect(() => {
    let alive = true
    api.authConfig().then((c) => { if (alive) setConfig(c) }, () => { if (alive) setConfig(null) })
    return () => { alive = false }
  }, [])
  const google = config?.google ?? false
  const microsoft = config?.microsoft ?? false
  const external = google || microsoft
  const passwordForm = config !== undefined && (!external || adminForm)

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

  const providerMessage = googleResult === 'full' || microsoftResult === 'full' ? SIGNUP_FULL
    : googleResult === 'failed' ? GOOGLE_FAILED
    : microsoftResult === 'failed' ? microsoftFailed(google) : ''
  const message = error || providerMessage || notice
  const card = (
    <section className="rounded-3xl bg-white/80 p-6">
      <h2 className="mb-4 text-2xl font-medium">Iniciar sesión</h2>
      {message && <p role="alert" className="mb-4 rounded-2xl bg-neg/10 px-4 py-3 text-neg">{message}</p>}
      {config && external && (
        <>
          <div className="space-y-3">
            {google && <GoogleSignInButton />}
            {microsoft && <MicrosoftSignInButton />}
          </div>
          <p className="mt-2 text-center text-xs text-zinc-500">{note(config)}</p>
        </>
      )}
      {external && !adminForm && (
        <p className="mt-4 text-center">
          <button type="button" className="text-xs text-zinc-500 hover:underline" onClick={() => setAdminForm(true)}>
            Acceso de administrador
          </button>
        </p>
      )}
      {external && adminForm && (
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
  )
  return <Landing signIn={card} />
}
