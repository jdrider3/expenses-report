import { Link } from 'react-router-dom'
import type { AppNotification } from '../api'
import { Icon, PATHS } from '../ui/icons'
import { SEVERITY_TONE, kindIcon, notificationPath, timeAgo } from '../ui/notifications'

interface Props {
  notification: AppNotification
  now: number
  onOpen: (n: AppNotification) => void
  onDismiss: (n: AppNotification) => void
}

// One row of the inbox: the whole card is a link to where it can be handled, with a separate button to dismiss it.
export default function NotificationItem({ notification: n, now, onOpen, onDismiss }: Props) {
  return (
    <li className="mb-2 flex items-start gap-1 rounded-2xl bg-primary-container/30 p-1 hover:bg-primary-container/50">
      <Link to={notificationPath(n)} onClick={() => onOpen(n)} className="flex min-w-0 flex-1 items-start gap-3 rounded-2xl p-2">
        <span className={`grid size-9 shrink-0 place-items-center rounded-full ${SEVERITY_TONE[n.severity]}`}>
          <Icon d={kindIcon(n.kind)} className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-sm ${n.read ? '' : 'font-medium'}`}>
            {n.title}
            {!n.read && <span className="ml-2 inline-block size-2 rounded-full bg-primary align-middle" role="img" aria-label="Sin leer" />}
          </span>
          {n.detail && <span className="block truncate text-xs text-zinc-500">{n.detail}</span>}
          <span className="block text-[11px] text-zinc-400">{n.boardName} · {timeAgo(n.createdAt, now)}</span>
        </span>
      </Link>
      <button type="button" aria-label={`Descartar: ${n.title}`} title="Descartar" onClick={() => onDismiss(n)}
        className="grid size-8 shrink-0 place-items-center rounded-full text-zinc-500 hover:bg-white">
        <Icon d={PATHS.close} className="size-4" />
      </button>
    </li>
  )
}
