import { useState } from 'react'
import type { Summary } from '../../api'
import { goalColor } from '../../ui/goalColor'
import { MoneyInput } from '../../ui/MoneyInput'
import { Sheet } from '../../ui/Sheet'
import { btn, field } from '../../ui/styles'
import { useBusy } from '../../ui/useBusy'
import { errorMessage, formatCOP } from '../../util'
import { GOAL_WARNING, savingsWarning } from '../AhorroPanel'

export type SavingsChanges = { savingsBase?: number; savingsGoal?: number }

function AmountSheet({ title, warning, value, onSave, onClose }:
  { title: string; warning: string; value: number; onSave: (amount: number) => Promise<void>; onClose: () => void }) {
  const [amount, setAmount] = useState(value)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    return run(async () => {
      try {
        await onSave(amount)
        onClose()
      } catch (err) {
        setError(errorMessage(err))
      }
    })
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="text-zinc-600">{warning}</p>
        <MoneyInput aria-label="Monto" className={`${field} h-12 text-right text-xl`} value={amount} onChange={setAmount} />
        {error && <p role="alert" className="text-sm text-neg">Error: {error}</p>}
        <button type="submit" disabled={busy || amount === value} className={`${btn.filled} h-12`}>Guardar</button>
      </form>
    </Sheet>
  )
}

const change = 'min-h-12 w-full rounded-full bg-primary-container px-5 font-medium text-primary-dark'

// The month's savings. onChange is left out when the month or the board cannot be edited.
export function SavingsTab({ s, onChange }: { s: Summary; onChange?: (changes: SavingsChanges) => Promise<void> }) {
  const [editing, setEditing] = useState<'base' | 'goal' | null>(null)
  const hasGoal = s.metaAhorro > 0
  const percent = Math.min(100, s.porcentajeMeta)
  return (
    <div className="space-y-3 rounded-3xl bg-white p-4">
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2">
        <dt className="text-zinc-600">Ahorro fijo</dt>
        <dd className="text-right font-medium">{formatCOP(s.ahorroFijo)}</dd>
        <dt className="text-zinc-600">Meta</dt>
        <dd className="text-right font-medium">{hasGoal ? formatCOP(s.metaAhorro) : 'Sin definir'}</dd>
        <dt className="text-zinc-600">Ahorro posible</dt>
        <dd className="text-right font-medium">{formatCOP(s.ahorroPosible)}</dd>
      </dl>
      {hasGoal && (
        <>
          <div role="progressbar" aria-label="Avance hacia la meta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
            className="h-3 overflow-hidden rounded-full bg-save-container">
            <div className="h-full" style={{ width: `${percent}%`, backgroundColor: goalColor(s.porcentajeMeta) }} />
          </div>
          <p>
            {s.porcentajeMeta}% de la meta.{' '}
            {s.ahorroPosible >= s.metaAhorro
              ? `Con lo que llevas la alcanzas${s.ahorroPosible > s.metaAhorro ? ` y te sobran ${formatCOP(s.ahorroPosible - s.metaAhorro)}` : ''}.`
              : `Te faltan ${formatCOP(s.metaAhorro - s.ahorroPosible)}.`}
          </p>
        </>
      )}
      {s.ahorroPlaneado > s.ahorroFijo && (
        <p className="text-warn">El ahorro fijo bajó de {formatCOP(s.ahorroPlaneado)} a {formatCOP(s.ahorroFijo)} para cubrir los gastos.</p>
      )}
      {onChange && (
        <>
          <button type="button" className={change} onClick={() => setEditing('base')}>Cambiar ahorro fijo</button>
          <button type="button" className={change} onClick={() => setEditing('goal')}>Cambiar meta</button>
        </>
      )}
      {onChange && editing === 'base' && (
        <AmountSheet title="Ahorro fijo" warning={savingsWarning(s.ahorroMaximo)} value={s.ahorroPlaneado}
          onSave={(savingsBase) => onChange({ savingsBase })} onClose={() => setEditing(null)} />
      )}
      {onChange && editing === 'goal' && (
        <AmountSheet title="Meta de ahorro" warning={GOAL_WARNING} value={s.metaAhorro}
          onSave={(savingsGoal) => onChange({ savingsGoal })} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}
