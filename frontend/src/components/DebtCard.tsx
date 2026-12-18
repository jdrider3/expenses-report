import { useBoardPath } from '../ui/useBoardPath'
import { Link } from 'react-router-dom'
import type { Debt } from '../api'
import { DebtBadge } from '../ui/category'
import { EntityBadge } from '../ui/EntityBadge'
import { Icon, PATHS } from '../ui/icons'
import { ProgressBar } from '../ui/ProgressBar'
import { daysUntil, formatCOP, formatMonthYear, formatShortDate } from '../util'

type Tone = 'neutral' | 'warn' | 'neg'

const TILE: Record<Tone, string> = {
  neutral: 'bg-primary-container/50 [&_svg]:text-primary',
  warn: 'bg-warn-container [&_svg]:text-warn',
  neg: 'bg-neg/10 [&_svg]:text-neg',
}
const NOTE: Record<Tone, string> = { neutral: 'text-zinc-500', warn: 'text-warn', neg: 'text-neg' }

// A payment within a week is highlighted; one whose date has passed is overdue.
function dueNote(days: number | null): { text: string; tone: Tone } | null {
  if (days === null) return null
  if (days < 0) return { text: `Vencida hace ${-days} ${-days === 1 ? 'día' : 'días'}`, tone: 'neg' }
  if (days === 0) return { text: 'Hoy', tone: 'warn' }
  if (days === 1) return { text: 'Mañana', tone: 'warn' }
  return { text: `En ${days} días`, tone: days <= 7 ? 'warn' : 'neutral' }
}

function Stat({ icon, label, value, note, tone = 'neutral' }:
  { icon: string; label: string; value: string; note?: string; tone?: Tone }) {
  return (
    <div className={`flex items-start gap-2 rounded-2xl px-3 py-2 ${TILE[tone]}`}>
      <Icon d={icon} className="mt-0.5 size-5 shrink-0" />
      <div className="min-w-0">
        <dt className="text-xs text-zinc-500">{label}</dt>
        <dd className="font-medium">{value}</dd>
        {note && <dd className={`text-xs ${NOTE[tone]}`}>{note}</dd>}
      </div>
    </div>
  )
}

// One debt in the list: what it is, what is left, and when the next cuota is due. The whole card opens the debt.
// showEntity is off inside an entity panel, whose header already names it.

export function DebtCard({ debt, showEntity = true }: { debt: Debt; showEntity?: boolean }) {
  const boardPath = useBoardPath()
  const left = debt.totalCuotas - debt.nextNumber + 1
  const due = dueNote(daysUntil(debt.nextDate))
  return (
    <li className="relative space-y-3 rounded-3xl bg-white p-4 transition-shadow hover:shadow-md">
      <div className="flex items-center gap-3">
        <DebtBadge name={debt.name} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-medium max-md:whitespace-normal">
            <Link className="text-primary after:absolute after:inset-0 after:rounded-3xl hover:underline" to={boardPath(`/deudas/${debt.id}`)}>
              {debt.name}
            </Link>
          </h3>
          {showEntity && debt.entity && (
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-zinc-500">
              <EntityBadge name={debt.entity} />
              <span className="truncate">{debt.entity}</span>
            </p>
          )}
        </div>
        {debt.paid ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-ok-container px-3 py-1 text-xs font-medium text-ok">
            <Icon d={PATHS.check} className="size-4" />
            Pagada
          </span>
        ) : (
          <div className="text-right">
            <p className="text-xs text-zinc-500">Saldo</p>
            <p className="text-lg font-medium">{formatCOP(debt.balance)}</p>
          </div>
        )}
        <Icon d={PATHS.chevronRight} className="size-5 shrink-0 text-zinc-400" />
      </div>
      <ProgressBar original={debt.originalAmount} balance={debt.balance} label={`Avance de ${debt.name}`} />
      {!debt.paid && (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat icon={PATHS.payments} label="Cuota" value={formatCOP(debt.nextPayment)} />
          <Stat icon={PATHS.numbered} label="Cuotas" value={`${debt.nextNumber} de ${debt.totalCuotas}`}
            note={left === 1 ? 'Queda 1' : `Quedan ${left}`} />
          <Stat icon={PATHS.event} label="Próximo pago" value={formatShortDate(debt.nextDate)}
            note={due?.text} tone={due?.tone} />
          <Stat icon={PATHS.flag} label="Termina" value={formatMonthYear(debt.endDate)} />
        </dl>
      )}
    </li>
  )
}
