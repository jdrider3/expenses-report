import { NavLink } from 'react-router-dom'
import { useAuth } from '../auth'
import Logo from '../ui/Logo'

const link = ({ isActive }: { isActive: boolean }) =>
  `flex h-full items-center border-b-2 px-1 font-medium ${
    isActive ? 'border-primary text-primary' : 'border-transparent text-primary/70 hover:text-primary'
  }`

export default function AppBar() {
  const { user, logout } = useAuth()
  return (
    <header className="flex h-14 items-stretch gap-6 bg-primary-container px-4 text-primary sm:px-6">
      <span className="flex items-center"><Logo /></span>
      <nav className="flex gap-5">
        {user?.role === 'admin' ? (
          <NavLink to="/usuarios" className={link}>Usuarios</NavLink>
        ) : (
          <>
            <NavLink to="/" end className={link}>Meses</NavLink>
            <NavLink to="/plantillas" className={link}>Gastos e ingresos recurrentes</NavLink>
            <NavLink to="/deudas" className={link}>Deudas</NavLink>
          </>
        )}
      </nav>
      <div className="ml-auto flex items-center gap-3">
        {user && <span className="hidden sm:inline">{user.username}</span>}
        <button type="button" className="rounded-full px-3 py-1 font-medium hover:bg-white/60" onClick={() => logout()}>Cerrar sesión</button>
      </div>
    </header>
  )
}
