import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'
import { Icon, PATHS } from '../ui/icons'
import { barItem } from '../ui/styles'
import NotificationPanel from './NotificationPanel'

export const POLL_MS = 60_000

// bar: the labelled item of a phone's bottom bar, instead of the round button of the top bar.
export default function NotificationBell({ bar = false }: { bar?: boolean }) {
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)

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
        className={bar ? barItem.base : 'relative grid size-9 place-items-center rounded-full text-primary hover:bg-primary-container'}>
        <span className={bar ? `relative ${barItem.pill}` : undefined}>
          <Icon d={PATHS.bell} className="size-6" />
          {unread > 0 && (
            <span aria-hidden="true" className={`absolute grid min-w-4 place-items-center rounded-full bg-neg px-1 text-[10px] font-bold leading-4 text-white ${bar ? 'top-0 right-2' : '-top-2 -right-2'}`}>
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </span>
        {bar && <span aria-hidden="true">Avisos</span>}
      </button>
      {open && <NotificationPanel onClose={() => setOpen(false)} onChange={refresh} />}
    </>
  )
}
