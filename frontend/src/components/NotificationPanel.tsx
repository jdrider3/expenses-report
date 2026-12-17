import { useCallback, useEffect, useRef, useState } from 'react'
import { type AppNotification, api } from '../api'
import { Icon, PATHS } from '../ui/icons'
import { GROUPS, TABS, groupOf, inTab, type NotificationTab } from '../ui/notifications'
import NotificationItem from './NotificationItem'

interface Props {
  onClose: () => void
  /** Called after something was read or dismissed, so the bell can recount. */
  onChange: () => void
}

// The inbox: a panel down the right edge (a native modal <dialog>, so focus stays inside and Esc closes it) with a
// tab per kind of notice, items grouped by day, and every item a link to where it can be handled.
export default function NotificationPanel({ onClose, onChange }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [items, setItems] = useState<AppNotification[] | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<NotificationTab>('Todos')
  const [now] = useState(() => Date.now())

  const load = useCallback(() => {
    setError('')
    api.listNotifications().then(setItems, (e: unknown) => setError(e instanceof Error ? e.message : 'No se pudieron cargar los avisos'))
  }, [])
  useEffect(load, [load])
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal() }, [])

  function open(n: AppNotification) {
    if (!n.read) api.readNotification(n.id).then(onChange, onChange)
    onClose()
  }

  async function dismiss(n: AppNotification) {
    setError('')
    try {
      await api.dismissNotification(n.id)
      setItems((list) => list?.filter((x) => x.id !== n.id) ?? null)
      onChange()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo descartar el aviso')
    }
  }

  const shown = (items ?? []).filter((n) => inTab(n, tab))
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: clicking the backdrop is a mouse shortcut; Esc (onCancel) closes it from the keyboard
    <dialog
      ref={ref}
      aria-labelledby="notifications-title"
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      className="m-0 ml-auto h-full max-h-none w-[26rem] max-w-full bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-black/30"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h2 id="notifications-title" className="text-lg font-medium text-primary">Avisos</h2>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="grid size-8 place-items-center rounded-full hover:bg-zinc-100">
            <Icon d={PATHS.close} />
          </button>
        </div>
        <div role="tablist" aria-label="Tipo de aviso" className="flex gap-1 overflow-auto px-4 py-2">
          {TABS.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${tab === t ? 'bg-primary text-white' : 'bg-primary-container/60 text-primary'}`}>
              {t}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-auto px-4 pb-4">
          {error && (
            <p role="alert" className="mt-2 rounded-2xl bg-neg/10 px-3 py-2 text-sm text-neg">
              {error} {items === null && <button type="button" className="font-medium underline" onClick={load}>Reintentar</button>}
            </p>
          )}
          {items === null && !error && <p className="mt-10 text-center text-sm text-zinc-500">Cargando…</p>}
          {items !== null && shown.length === 0 && <p className="mt-10 text-center text-sm text-zinc-500">Nada por aquí.</p>}
          {GROUPS.map((g) => {
            const rows = shown.filter((n) => groupOf(n.createdAt, now) === g)
            if (rows.length === 0) return null
            return (
              <section key={g} aria-label={g} className="mt-3">
                <h3 className="px-1 pb-1 text-xs font-medium uppercase tracking-wide text-zinc-500">{g}</h3>
                <ul>
                  {rows.map((n) => (
                    <NotificationItem key={n.id} notification={n} now={now} onOpen={open} onDismiss={dismiss} />
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      </div>
    </dialog>
  )
}
