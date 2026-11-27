import { NavLink } from 'react-router-dom'

const link = ({ isActive }: { isActive: boolean }) =>
  `flex h-full items-center border-b-2 px-1 font-medium ${
    isActive ? 'border-primary text-primary' : 'border-transparent text-primary/70 hover:text-primary'
  }`

export default function AppBar() {
  return (
    <header className="flex h-14 items-stretch gap-6 bg-primary-container px-4 text-primary sm:px-6">
      <span className="flex items-center text-lg font-medium">Finanzas</span>
      <nav className="flex gap-5">
        <NavLink to="/" end className={link}>Meses</NavLink>
        <NavLink to="/plantillas" className={link}>Gastos e ingresos recurrentes</NavLink>
      </nav>
    </header>
  )
}
