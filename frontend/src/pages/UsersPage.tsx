import { useCallback, useEffect, useState } from 'react'
import { api, type NewAccount, type User } from '../api'
import { useAuth } from '../auth'
import ActivityLog from '../components/ActivityLog'
import { DeleteUserDialog } from '../components/DeleteUserDialog'
import { EditUserDialog, type UserChanges } from '../components/EditUserDialog'
import { NewUserDialog } from '../components/NewUserDialog'
import { TempPasswordDialog } from '../components/TempPasswordDialog'
import { Section, TableWrap, Th } from '../ui/Section'
import { btn, t } from '../ui/styles'
import { useConfirm } from '../ui/useConfirm'
import { errorMessage } from '../util'

interface Reveal { username: string; password: string }

const rowButton = 'rounded-full px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary-container'

// Account management for the admin: create, edit, deactivate, reset a password and delete, plus the activity log.
// The server refuses the dangerous cases too (your own account, the last administrator); the page just does not offer
// what cannot work.
export default function UsersPage() {
  const { user: me } = useAuth()
  const [users, setUsers] = useState<User[] | null>(null)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<User | null>(null)
  const [deleting, setDeleting] = useState<User | null>(null)
  const [reveal, setReveal] = useState<Reveal | null>(null)
  // Changes whenever something was done, so the activity log reads itself again.
  const [changes, setChanges] = useState(0)
  const { ask, dialog: confirmDialog } = useConfirm()
  // With Google or Microsoft sign-in on, only administrators have passwords. If the server cannot say, it still enforces that.
  const [external, setExternal] = useState(false)
  useEffect(() => {
    let alive = true
    api.authConfig().then((c) => { if (alive) setExternal(c.google || c.microsoft) }, () => {})
    return () => { alive = false }
  }, [])

  const load = useCallback(() => api.listUsers().then(setUsers).catch((e) => setError(errorMessage(e))), [])
  useEffect(() => { load() }, [load])

  // After a change was saved: read the list again. If that fails the change still happened, and the message says so
  // (otherwise the admin might do it twice).
  const done = async () => {
    try {
      setUsers(await api.listUsers())
    } catch {
      setError('No se pudo actualizar la lista (el cambio sí se guardó). Recarga la página.')
    }
    setChanges((n) => n + 1)
  }

  // Runs an action from a row button; a refusal from the server is shown at the top of the page.
  const act = async (fn: () => Promise<void>) => {
    setError('')
    try {
      await fn()
      await done()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const create = async (account: NewAccount) => {
    const created = await api.createUser(account)
    setCreating(false)
    if (created.temporaryPassword) setReveal({ username: created.user.username, password: created.temporaryPassword })
    await done()
  }

  const edit = async (user: User, c: UserChanges) => {
    await api.updateUser(user.id, c)
    setEditing(null)
    await done()
  }

  const remove = async (user: User) => {
    await api.deleteUser(user.id)
    setDeleting(null)
    await done()
  }

  const deactivate = (u: User) => act(async () => {
    const yes = await ask(`${u.username} no podrá iniciar sesión y se cerrarán sus sesiones abiertas. Podrás reactivar la cuenta cuando quieras.`,
      { title: 'Desactivar usuario', confirmLabel: 'Desactivar' })
    if (yes) await api.updateUser(u.id, { active: false })
  })

  const resetPassword = (u: User) => act(async () => {
    const yes = await ask(`Se generará una contraseña temporal para ${u.username}. Esto cerrará sus sesiones abiertas y tendrá que cambiarla al iniciar sesión.`,
      { title: 'Restablecer contraseña', confirmLabel: 'Restablecer' })
    if (!yes) return
    const { temporaryPassword } = await api.resetUserPassword(u.id)
    setReveal({ username: u.username, password: temporaryPassword })
  })

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-medium">Usuarios</h1>
        <button type="button" className={btn.filled} onClick={() => setCreating(true)}>Agregar usuario</button>
      </div>
      {error && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>}
      {!error && users === null && <p className="text-zinc-500">Cargando…</p>}
      {users && (
        <Section title="Cuentas">
          <TableWrap>
            <table className={t.table}>
              <thead>
                <tr><Th>Usuario</Th><Th>Correo</Th><Th>Rol</Th><Th>Estado</Th><Th /></tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const byProvider = external && u.role === 'user'
                  return (
                  <tr key={u.id} className={t.tr}>
                    <td className={t.td}>{u.username}</td>
                    <td className={t.td}>{u.email ?? '—'}</td>
                    <td className={t.td}>{u.role === 'admin' ? 'Administrador' : 'Usuario'}</td>
                    <td className={t.td}>
                      {u.active ? 'Activo' : 'Inactivo'}
                      {!byProvider && u.mustChangePassword && ' · debe cambiar la contraseña'}
                      {!byProvider && !u.hasPassword && ' · sin contraseña'}
                      {byProvider && !u.email && ' · sin correo: no puede entrar'}
                    </td>
                    <td className={`${t.td} whitespace-nowrap text-right`}>
                      {u.id === me?.id ? (
                        <span className="px-2 text-xs text-zinc-500">Tu cuenta</span>
                      ) : (
                        <>
                          <button type="button" className={rowButton} aria-label={`Editar ${u.username}`} onClick={() => setEditing(u)}>Editar</button>
                          {u.active ? (
                            <button type="button" className={rowButton} aria-label={`Desactivar ${u.username}`} onClick={() => deactivate(u)}>Desactivar</button>
                          ) : (
                            <button type="button" className={rowButton} aria-label={`Reactivar ${u.username}`}
                              onClick={() => act(async () => { await api.updateUser(u.id, { active: true }) })}>Reactivar</button>
                          )}
                          {u.hasPassword && !byProvider && (
                            <button type="button" className={rowButton} aria-label={`Restablecer contraseña de ${u.username}`} onClick={() => resetPassword(u)}>Contraseña</button>
                          )}
                          <button type="button" className={btn.danger} aria-label={`Eliminar ${u.username}`} onClick={() => setDeleting(u)}>Eliminar</button>
                        </>
                      )}
                    </td>
                  </tr>
                  )
                })}
              </tbody>
            </table>
          </TableWrap>
        </Section>
      )}

      <ActivityLog key={changes} />

      {creating && <NewUserDialog externalSignIn={external} onSubmit={create} onClose={() => setCreating(false)} />}
      {editing && <EditUserDialog user={editing} onSubmit={(c) => edit(editing, c)} onClose={() => setEditing(null)} />}
      {deleting && <DeleteUserDialog username={deleting.username} onConfirm={() => remove(deleting)} onClose={() => setDeleting(null)} />}
      {reveal && <TempPasswordDialog username={reveal.username} password={reveal.password} onClose={() => setReveal(null)} />}
      {confirmDialog}
    </main>
  )
}
