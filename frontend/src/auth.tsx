import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, type User } from './api'

type Status = 'loading' | 'anonymous' | 'authenticated'
interface AuthState { status: Status; user: User | null; notice: string }

interface Auth extends AuthState {
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
  changePassword: (current: string, next: string) => Promise<void>
}

const EXPIRED = 'Tu sesión expiró. Inicia sesión de nuevo.'

const AuthContext = createContext<Auth | null>(null)

// Holds who is signed in. The session itself is an HttpOnly cookie the browser sends; the page only
// knows the account the server reports, and drops it as soon as any request finds the session gone.
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null, notice: '' })

  useEffect(() => {
    let alive = true
    const signedIn = (user: User) => { if (alive) setState({ status: 'authenticated', user, notice: '' }) }
    api.me().then(signedIn).catch(() => { if (alive) setState({ status: 'anonymous', user: null, notice: '' }) })
    const off = api.onSessionEvent((event) => {
      if (event === 'unauthorized') {
        // Only someone who was signed in gets the "expired" notice; the first check of a visitor is not news.
        setState((prev) => (prev.status === 'authenticated' ? { status: 'anonymous', user: null, notice: EXPIRED } : prev))
      } else {
        api.me().then(signedIn).catch(() => {})
      }
    })
    return () => { alive = false; off() }
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const user = await api.login(username, password)
    setState({ status: 'authenticated', user, notice: '' })
  }, [])

  const logout = useCallback(async () => {
    try { await api.logout() } catch { /* the session is dropped locally either way */ }
    setState({ status: 'anonymous', user: null, notice: '' })
  }, [])

  const changePassword = useCallback(async (current: string, next: string) => {
    const user = await api.changePassword(current, next)
    setState({ status: 'authenticated', user, notice: '' })
  }, [])

  const value = useMemo(() => ({ ...state, login, logout, changePassword }), [state, login, logout, changePassword])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>')
  return auth
}
