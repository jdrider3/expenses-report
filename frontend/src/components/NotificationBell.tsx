import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Icon, PATHS } from '../ui/icons'
import NotificationPanel from './NotificationPanel'

export const POLL_MS = 60_000

// The bell of the top bar: the unread count (asked again every minute) and the inbox panel it opens.
export default function NotificationBell() {
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)

  // A failed count keeps the last number: a notice a minute late is fine, and the panel reports its own errors.
  const refresh = useCallback(() => { api.notificationCount().then((r) => setUnread(r.unread), () => {}) }, [])
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, POLL_MS)
    return () => clearInterval(timer)
  }, [refresh])

  return (
    <>
      <button type="button" onClick={() => { refresh(); setOpen(true) }} aria-haspopup="dialog" title="Avisos"
        aria-label={unread > 0 ? `Avisos, ${unread} sin leer` : 'Avisos'}
        className="relative grid size-9 place-items-center rounded-full text-primary hover:bg-primary-container">
        <Icon d={PATHS.bell} className="size-6" />
        {unread > 0 && (
          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-neg px-1 text-[10px] font-bold leading-4 text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && <NotificationPanel onClose={() => setOpen(false)} onChange={refresh} />}
    </>
  )
}
