import type { Debt } from '../api'
import { EntityBadge } from '../ui/EntityBadge'
import type { EntityGroup } from '../ui/entities'
import { DebtCard } from './DebtCard'

const NO_ENTITY = 'Sin entidad'

// The debts held with one entity: a panel named after it, with one card per debt.
export function EntityPanel({ group }: { group: EntityGroup<Debt> }) {
  const name = group.name || NO_ENTITY
  const count = group.items.length
  return (
    <section aria-label={name} className="space-y-3 rounded-[2rem] bg-white/50 p-3 ring-1 ring-primary/10">
      <header className="flex items-center gap-3 px-2 pt-1">
        {group.name ? (
          <EntityBadge name={group.name} size="md" />
        ) : (
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-zinc-200 text-sm font-bold text-zinc-500">?</span>
        )}
        <h2 className="min-w-0 flex-1 truncate text-base font-medium">{name}</h2>
        <span className="rounded-full bg-primary-container px-3 py-1 text-xs font-medium text-primary">
          {count === 1 ? '1 deuda' : `${count} deudas`}
        </span>
      </header>
      <ul className="space-y-2">
        {group.items.map((d) => <DebtCard key={d.id} debt={d} showEntity={false} />)}
      </ul>
    </section>
  )
}
