import { useCallback, useEffect, useState } from 'react'
import { api, type AuditEvent } from '../api'
import { Section, TableWrap, Th } from '../ui/Section'
import { t } from '../ui/styles'
import { errorMessage, formatDateTime } from '../util'

const PAGE = 50

const ACTIONS: Record<string, string> = {
  'user.create': 'Creó la cuenta',
  'user.signup': 'Se registró',
  'user.update': 'Modificó la cuenta',
  'user.deactivate': 'Desactivó la cuenta',
  'user.activate': 'Reactivó la cuenta',
  'user.password_reset': 'Restableció la contraseña',
  'user.delete': 'Eliminó la cuenta',
  'login.success': 'Inició sesión',
  'login.failure': 'Intento de inicio de sesión fallido',
}

const LOGIN_METHODS: Record<string, string> = { password: 'con contraseña', google: 'con Google', microsoft: 'con Microsoft' }

// An action this version does not know is shown as it is, rather than hidden.
const actionLabel = (action: string) => ACTIONS[action] ?? action

function detailOf(e: AuditEvent): string {
  if (e.action.startsWith('login.') || e.action === 'user.signup') return LOGIN_METHODS[e.detail ?? ''] ?? e.detail ?? ''
  return e.detail ?? ''
}

// The admin's activity log: account changes and sign-ins, newest first. The page gives it a new `key` when it has
// just done something, which remounts it and reads the log again, so the new line shows without pressing Actualizar.
export default function ActivityLog() {
  const [events, setEvents] = useState<AuditEvent[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    setError('')
    return api.listAudit({ limit: PAGE }).then(
      (page) => { setEvents(page); setHasMore(page.length === PAGE) },
      (e) => setError(errorMessage(e)),
    )
  }, [])

  useEffect(() => { load() }, [load])

  const more = async () => {
    const last = events?.at(-1)
    if (!last) return
    setLoadingMore(true)
    try {
      const page = await api.listAudit({ limit: PAGE, before: last.id })
      setEvents((prev) => [...(prev ?? []), ...page])
      setHasMore(page.length === PAGE)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <Section title="Actividad">
      <div className="px-4 pb-2">
        <button type="button" className="rounded-full px-3 py-1 text-xs font-medium text-primary hover:bg-primary-container" onClick={load}>Actualizar</button>
      </div>
      {error && <p role="alert" className="mx-4 mb-2 rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>}
      {!error && events === null && <p className="px-4 pb-3 text-zinc-500">Cargando…</p>}
      {events?.length === 0 && <p className="px-4 pb-3 text-zinc-500">Todavía no hay actividad.</p>}
      {events && events.length > 0 && (
        <TableWrap>
          <table className={t.table}>
            <thead>
              <tr><Th>Fecha</Th><Th>Quién</Th><Th>Acción</Th><Th>Sobre</Th><Th>Detalle</Th><Th>IP</Th></tr>
            </thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id} className={t.tr}>
                  <td className={`${t.td} whitespace-nowrap`}>{formatDateTime(e.at)}</td>
                  <td className={t.td}>{e.actor}</td>
                  <td className={t.td}>{actionLabel(e.action)}</td>
                  <td className={t.td}>{e.target || '—'}</td>
                  <td className={t.td}>{detailOf(e)}</td>
                  <td className={t.td}>{e.ip || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      {hasMore && (
        <div className="px-4 py-3">
          <button type="button" className="rounded-full px-3 py-1 text-sm font-medium text-primary hover:bg-primary-container disabled:opacity-50" disabled={loadingMore} onClick={more}>Ver más</button>
        </div>
      )}
    </Section>
  )
}
