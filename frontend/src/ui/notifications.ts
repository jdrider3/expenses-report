import type { AppNotification, NotificationKind, NotificationSeverity } from '../api'
import { PATHS } from './icons'

export type NotificationTab = 'Todos' | 'Pagos' | 'Meses' | 'Tableros'
export const TABS: NotificationTab[] = ['Todos', 'Pagos', 'Meses', 'Tableros']

const KINDS: Record<NotificationKind, { icon: string; tab: Exclude<NotificationTab, 'Todos'> }> = {
  due_soon: { icon: PATHS.payments, tab: 'Pagos' },
  due_today: { icon: PATHS.payments, tab: 'Pagos' },
  ready_to_close: { icon: PATHS.event, tab: 'Meses' },
  month_closed: { icon: PATHS.event, tab: 'Meses' },
  shared: { icon: PATHS.share, tab: 'Tableros' },
}

// Literal class names so Tailwind finds them: amber for the day before, red for the due day, calm for the rest.
export const SEVERITY_TONE: Record<NotificationSeverity, string> = {
  info: 'bg-primary-container text-primary',
  warning: 'bg-warn/20 text-warn',
  danger: 'bg-neg/10 text-neg',
}

export const kindIcon = (kind: NotificationKind) => KINDS[kind].icon

export const inTab = (n: AppNotification, tab: NotificationTab) => tab === 'Todos' || KINDS[n.kind].tab === tab

// Where an item leads: the debt, the month, or the board itself.
export function notificationPath(n: AppNotification): string {
  if (n.debtId) return `/tableros/${n.boardId}/deudas/${n.debtId}`
  if (n.monthId) return `/tableros/${n.boardId}/meses/${n.monthId}`
  return `/tableros/${n.boardId}`
}

export type NotificationGroup = 'Hoy' | 'Esta semana' | 'Antes'
export const GROUPS: NotificationGroup[] = ['Hoy', 'Esta semana', 'Antes']

const startOfDay = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime() }

export function groupOf(createdAt: number, now: number): NotificationGroup {
  const day = 24 * 60 * 60 * 1000
  const age = startOfDay(now) - startOfDay(createdAt * 1000)
  if (age <= 0) return 'Hoy'
  return age < 7 * day ? 'Esta semana' : 'Antes'
}

// "hace 3 h", "ayer": how long ago an item was created.
export function timeAgo(createdAt: number, now: number): string {
  const minutes = Math.floor((now - createdAt * 1000) / 60000)
  if (minutes < 1) return 'ahora'
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `hace ${hours} h`
  const days = Math.round((startOfDay(now) - startOfDay(createdAt * 1000)) / (24 * 60 * 60 * 1000))
  return days <= 1 ? 'ayer' : `hace ${days} días`
}
