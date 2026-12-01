import { useEffect, useState } from 'react'
import { api, type User } from '../api'
import { Section, TableWrap, Th } from '../ui/Section'
import { t } from '../ui/styles'
import { errorMessage } from '../util'

// Read-only list of the accounts. Creating, deactivating and resetting them comes in a later change.
export default function UsersPage() {
  const [users, setUsers] = useState<User[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => { api.listUsers().then(setUsers).catch((e) => setError(errorMessage(e))) }, [])

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <h1 className="text-2xl font-medium">Usuarios</h1>
      {error && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>}
      {!error && users === null && <p className="text-zinc-500">Cargando…</p>}
      {users && (
        <Section title="Cuentas">
          <TableWrap>
            <table className={t.table}>
              <thead>
                <tr><Th>Usuario</Th><Th>Correo</Th><Th>Rol</Th><Th>Estado</Th></tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className={t.tr}>
                    <td className={t.td}>{u.username}</td>
                    <td className={t.td}>{u.email ?? '—'}</td>
                    <td className={t.td}>{u.role === 'admin' ? 'Administrador' : 'Usuario'}</td>
                    <td className={t.td}>
                      {u.active ? 'Activo' : 'Inactivo'}
                      {u.mustChangePassword && ' · debe cambiar la contraseña'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Section>
      )}
    </main>
  )
}
