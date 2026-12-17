import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, ApiError, type User } from './api'

// 'error': the server could not say whether there is a session (down, offline), which is not the same as none.
type Status = 'loading' | 'anonymous' | 'authenticated' | 'error'
interface AuthState { status: Status; user: User | null; notice: string }

interface Auth extends AuthState {
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  changePassword: (current: string, next: string) => Promise<void>
  // Records that the first-run guide was finished or skipped (false: it is wanted again).
  setTourDone: (done: boolean) => Promise<void>
  // Asks the server again after status 'error'.
  retry: () => void
}

const EXPIRED = 'Tu sesión expiró. Inicia sesión de nuevo.'
const UNVERIFIED = 'No se pudo verificar tu sesión. Inicia sesión de nuevo.'

const AuthContext = createContext<Auth | null>(null)

const signedIn = (user: User): AuthState => ({ status: 'authenticated', user, notice: '' })
// Only a 401 means "no session"; anything else (server down, offline) must not look like being signed out.
const noSession = (err: unknown): AuthState => ({
  status: err instanceof ApiError && err.status === 401 ? 'anonymous' : 'error', user: null, notice: '',
})

// Holds who is signed in. The session itself is an HttpOnly cookie the browser sends; the page only
// knows the account the server reports, and drops it as soon as any request finds the session gone.
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null, notice: '' })

  const check = useCallback(() => {
    setState({ status: 'loading', user: null, notice: '' })
    api.me().then((user) => setState(signedIn(user)), (err) => setState(noSession(err)))
  }, [])

  useEffect(() => {
    let alive = true
    api.me().then((user) => { if (alive) setState(signedIn(user)) }, (err) => { if (alive) setState(noSession(err)) })
    const off = api.onSessionEvent((event) => {
      if (event === 'unauthorized') {
        // Only someone who was signed in gets the "expired" notice; the first check of a visitor is not news.
        setState((prev) => (prev.status === 'authenticated' ? { status: 'anonymous', user: null, notice: EXPIRED } : prev))
      } else {
        // The account must change its password: re-read it so the change form shows. If that fails, do not stay on
        // screens that now answer 403; go back to the form and say why.
        api.me().then(
          (user) => { if (alive) setState(signedIn(user)) },
          () => { if (alive) setState({ status: 'anonymous', user: null, notice: UNVERIFIED }) },
        )
      }
    })
    return () => { alive = false; off() }
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const user = await api.login(username, password)
    setState(signedIn(user))
  }, [])

  const logout = useCallback(async () => {
    try { await api.logout() } catch { /* the session is dropped locally either way */ }
    setState({ status: 'anonymous', user: null, notice: '' })
  }, [])

  const changePassword = useCallback(async (current: string, next: string) => {
    const user = await api.changePassword(current, next)
    setState(signedIn(user))
  }, [])

  const setTourDone = useCallback(async (done: boolean) => {
    const user = await api.setTourDone(done)
    setState(signedIn(user))
  }, [])

  const value = useMemo(() => ({ ...state, login, logout, changePassword, setTourDone, retry: check }), [state, login, logout, changePassword, setTourDone, check])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>')
  return auth
}
