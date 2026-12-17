import { type ReactNode, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth'
import { CrumbContext } from '../ui/crumb'
import { Icon, PATHS } from '../ui/icons'
import { APP_NAME } from '../ui/Logo'
import { useBoardPath } from '../ui/useBoardPath'
import NotificationBell from './NotificationBell'

// The app's features, in the order of the rail. A new feature is one more entry here (its route goes in App.tsx).
// segment is the part of the address after the board; months are the start page, so theirs also covers "meses".
const FEATURES = [
  { segment: '', to: '/', label: 'Meses', d: PATHS.event },
  { segment: 'plantillas', to: '/plantillas', label: 'Recurrentes', d: PATHS.repeat },
  { segment: 'deudas', to: '/deudas', label: 'Deudas', d: PATHS.payments },
]

interface Props {
  /** The board selector, first step of the breadcrumb. Left out while the boards are loading or could not be loaded,
   * and then so are the rail's links and the rest of the breadcrumb. */
  selector?: ReactNode
  children: ReactNode
}

// A regular user's frame: a rail of features down the left (icons only on a narrow screen) and a top bar that is the
// breadcrumb, starting at the board.
export default function AppShell({ selector, children }: Props) {
  const { user, logout } = useAuth()
  const boardPath = useBoardPath()
  const [item, setItem] = useState('')
  const segment = useLocation().pathname.split('/')[3] ?? ''
  const feature = FEATURES.find((f) => f.segment === segment) ?? FEATURES[0]

  return (
    <div className="flex min-h-screen">
      <aside className="w-14 shrink-0 bg-primary-dark md:w-24">
        <div className="sticky top-0 flex flex-col gap-4 p-1.5">
          <img src="/icon.svg" alt={APP_NAME} className="mx-auto mt-1 size-9 md:size-10" />
          {selector && (
            <nav aria-label="Funciones" className="flex flex-col gap-1">
              {FEATURES.map((f) => {
                const active = f === feature
                return (
                  <Link key={f.to} to={boardPath(f.to)} title={f.label} aria-current={active ? 'page' : undefined}
                    className={`flex flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-[11px] leading-tight ${
                      active ? 'bg-white font-medium text-primary-dark' : 'text-white/80 hover:bg-white/10'
                    }`}>
                    <Icon d={f.d} className="size-6" />
                    <span className="max-md:sr-only">{f.label}</span>
                  </Link>
                )
              })}
            </nav>
          )}
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 border-b border-zinc-200 bg-white px-3 py-2 sm:px-5">
          {selector && (
            <>
              {selector}
              <nav aria-label="Ruta">
                <ol className="flex flex-wrap items-center gap-1">
                  <li className="flex items-center gap-1">
                    <Icon d={PATHS.chevronRight} className="size-4 text-zinc-400" />
                    {item
                      ? <Link to={boardPath(feature.to)} className="text-primary hover:underline">{feature.label}</Link>
                      : <span aria-current="page" className="font-medium">{feature.label}</span>}
                  </li>
                  {item && (
                    <li className="flex items-center gap-1">
                      <Icon d={PATHS.chevronRight} className="size-4 text-zinc-400" />
                      <span aria-current="page" className="font-medium">{item}</span>
                    </li>
                  )}
                </ol>
              </nav>
            </>
          )}
          <div className="ml-auto flex items-center gap-3 text-primary">
            <NotificationBell />
            {user && <span className="hidden sm:inline">{user.username}</span>}
            <button type="button" className="rounded-full px-3 py-1 font-medium hover:bg-primary-container" onClick={() => logout()}>Cerrar sesión</button>
          </div>
        </header>
        <CrumbContext.Provider value={setItem}>{children}</CrumbContext.Provider>
      </div>
    </div>
  )
}
