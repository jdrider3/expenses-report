import { useCallback, useRef, useState } from 'react'
import { useAuth } from '../auth'
import { useDismiss } from '../ui/useDismiss'

// The account on a phone: the initial in a circle, with the name and the way out behind it.
export function AccountMenu() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useDismiss(open, root, button, useCallback(() => setOpen(false), []))

  return (
    <div ref={root} className="relative shrink-0">
      <button ref={button} type="button" aria-expanded={open} aria-label="Cuenta" onClick={() => setOpen(!open)}
        className="grid size-11 place-items-center rounded-full bg-primary-container font-bold text-primary-dark uppercase">
        {user?.username.charAt(0)}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-56 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-lg">
          <p className="truncate px-3 py-2 text-zinc-500">{user?.username}</p>
          <button type="button" className="min-h-11 w-full rounded-xl px-3 text-left font-medium text-primary hover:bg-primary-container/60" onClick={() => logout()}>
            Cerrar sesión
          </button>
        </div>
      )}
    </div>
  )
}
