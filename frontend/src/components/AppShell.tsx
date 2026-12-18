import { type ReactNode, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth'
import { CrumbContext } from '../ui/crumb'
import { Icon, PATHS } from '../ui/icons'
import { APP_NAME } from '../ui/Logo'
import { barItem } from '../ui/styles'
import { useBoardPath } from '../ui/useBoardPath'
import { useIsPhone } from '../ui/useIsPhone'
import { AccountMenu } from './AccountMenu'
import NotificationBell from './NotificationBell'

// The app's features, in the order of the rail. A new feature is one more entry here (its route goes in App.tsx).
// segment is the part of the address after the board; months are the start page, so theirs also covers "meses".
const FEATURES = [
  { segment: '', to: '/', list: '/meses', label: 'Meses', d: PATHS.event },
  { segment: 'plantillas', to: '/plantillas', label: 'Plan Mensual', d: PATHS.repeat },
  { segment: 'deudas', to: '/deudas', label: 'Deudas', d: PATHS.payments },
]

interface Props {
  /** The board selector, first step of the breadcrumb. Left out while the boards are loading or could not be loaded,
   * and then so are the rail's links and the rest of the breadcrumb. */
  selector?: ReactNode
  children: ReactNode
}

// A regular user's frame. Wide: a rail of features down the left and a top bar that is the breadcrumb, starting at
// the board. Phone: the features and the inbox in a bottom bar, under a top bar with the board and where you are.
export default function AppShell({ selector, children }: Props) {
  const { user, logout } = useAuth()
  const boardPath = useBoardPath()
  const [item, setItem] = useState('')
  const segment = useLocation().pathname.split('/')[3] ?? ''
  const feature = FEATURES.find((f) => f.segment === segment) ?? FEATURES[0]
  const phone = useIsPhone()

  const crumb = item
    ? <Link to={boardPath(feature.to)} className="text-primary hover:underline">{feature.label}</Link>
    : <span aria-current="page" className="font-medium">{feature.label}</span>
  const page = <CrumbContext.Provider value={setItem}>{children}</CrumbContext.Provider>

  // One tree for both widths, with the page at the same place in it: crossing the width must not remount the page.
  return (
    <div className={phone ? 'min-h-screen pb-[4.5rem]' : 'flex min-h-screen'}>
      {!phone && (
        <aside className="w-24 shrink-0 bg-primary-dark">
          <div className="sticky top-0 flex flex-col gap-4 p-1.5">
            <img src="/icon.svg" alt={APP_NAME} className="mx-auto mt-1 size-10" />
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
                      <span>{f.label}</span>
                    </Link>
                  )
                })}
              </nav>
            )}
          </div>
        </aside>
      )}
      <div className={phone ? undefined : 'min-w-0 flex-1'}>
        {phone ? (
          <header className="sticky top-0 z-10 flex min-h-14 items-center gap-2 border-b border-zinc-200 bg-white px-2 py-1">
            {selector ? (
              <>
                {item && (
                  <Link to={boardPath(feature.list ?? feature.to)} aria-label={`Volver a ${feature.label}`} className="grid size-11 shrink-0 place-items-center rounded-full text-primary">
                    <Icon d={PATHS.chevronRight} className="size-6 rotate-180" />
                  </Link>
                )}
                {selector}
                <span className="min-w-0 flex-1 truncate text-base font-medium">{feature.label}</span>
              </>
            ) : (
              <img src="/icon.svg" alt={APP_NAME} className="mr-auto size-9" />
            )}
            <AccountMenu />
          </header>
        ) : (
          <header className="sticky top-0 z-10 flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 border-b border-zinc-200 bg-white px-3 py-2 sm:px-5">
            {selector && (
              <>
                {selector}
                <nav aria-label="Ruta">
                  <ol className="flex flex-wrap items-center gap-1">
                    <li className="flex items-center gap-1">
                      <Icon d={PATHS.chevronRight} className="size-4 text-zinc-400" />
                      {crumb}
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
              {user && <span>{user.username}</span>}
              <button type="button" className="rounded-full px-3 py-1 font-medium hover:bg-primary-container" onClick={() => logout()}>Cerrar sesión</button>
            </div>
          </header>
        )}
        {page}
      </div>
      {phone && (
        <nav aria-label="Funciones" className="fixed inset-x-0 bottom-0 z-20 grid h-[4.5rem] auto-cols-fr grid-flow-col border-t border-zinc-200 bg-white">
          {selector && FEATURES.map((f) => (
            <Link key={f.to} to={boardPath(f.to)} aria-current={f === feature ? 'page' : undefined} className={barItem.base}>
              <span className={`${barItem.pill} ${f === feature ? 'bg-primary-container' : ''}`}>
                <Icon d={f.d} className="size-6" />
              </span>
              <span className="max-w-full truncate">{f.label}</span>
            </Link>
          ))}
          <NotificationBell bar />
        </nav>
      )}
    </div>
  )
}
