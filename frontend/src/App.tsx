import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import AppBar from './components/AppBar'
import BoardLayout from './components/BoardLayout'
import ChangePasswordPage from './pages/ChangePasswordPage'
import DebtPage from './pages/DebtPage'
import DebtsPage from './pages/DebtsPage'
import LoginPage from './pages/LoginPage'
import MonthPage from './pages/MonthPage'
import MonthsPage from './pages/MonthsPage'
import StartPage from './pages/StartPage'
import TemplatesPage from './pages/TemplatesPage'
import UsersPage from './pages/UsersPage'
import { btn } from './ui/styles'

// What each kind of account can reach. The server enforces this too (403); here it decides what is shown.
function Screens() {
  const { user } = useAuth()
  if (user?.role === 'admin') {
    return (
      <Routes>
        <Route path="/usuarios" element={<UsersPage />} />
        <Route path="*" element={<Navigate to="/usuarios" replace />} />
      </Routes>
    )
  }
  return (
    <Routes>
      <Route path="/tableros/:boardId" element={<BoardLayout />}>
        <Route index element={<StartPage />} />
        <Route path="meses" element={<MonthsPage />} />
        <Route path="meses/:id" element={<MonthPage />} />
        <Route path="plantillas" element={<TemplatesPage />} />
        <Route path="deudas" element={<DebtsPage />} />
        <Route path="deudas/:id" element={<DebtPage />} />
        <Route path="*" element={<Navigate to=".." relative="path" replace />} />
      </Route>
      {/* Any other address (the start page, a bookmark from before boards) is opened in the board last used. */}
      <Route path="*" element={<BoardLayout />} />
    </Routes>
  )
}

function Shell() {
  const { status, user, retry } = useAuth()
  if (status === 'loading') return <p className="p-6 text-zinc-500">Cargando…</p>
  if (status === 'error') {
    return (
      <main className="mx-auto max-w-sm space-y-4 p-6">
        <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.</p>
        <button type="button" className={btn.filled} onClick={retry}>Reintentar</button>
      </main>
    )
  }
  if (!user) return <LoginPage />
  if (user.mustChangePassword) return <ChangePasswordPage />
  return (
    <>
      {/* A regular user's header is the boards', drawn by BoardLayout as part of AppShell. */}
      {user.role === 'admin' && <AppBar />}
      <Screens />
    </>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  )
}
