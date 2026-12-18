import { useState } from 'react'
import type { Summary } from '../../api'
import { goalColor } from '../../ui/goalColor'
import { Sheet } from '../../ui/Sheet'
import { btn, phoneBtn } from '../../ui/styles'
import { formatCOP } from '../../util'
import { GOAL_WARNING, goalGap, savingsWarning } from '../AhorroPanel'
import { MoneyField } from './MoneyField'
import { useSheetAction } from './useSheetAction'

export type SavingsChanges = { savingsBase?: number; savingsGoal?: number }

function AmountSheet({ title, warning, value, onSave, onClose }:
  { title: string; warning: string; value: number; onSave: (amount: number) => Promise<void>; onClose: () => void }) {
  const [amount, setAmount] = useState(value)
  const { error, busy, attempt } = useSheetAction(onClose)
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    return attempt(() => onSave(amount))
  }
  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="text-zinc-600">{warning}</p>
        <MoneyField value={amount} onChange={setAmount} />
        {error && <p role="alert" className="text-sm text-neg">Error: {error}</p>}
        <button type="submit" disabled={busy || amount === value} className={`${btn.filled} h-12`}>Guardar</button>
      </form>
    </Sheet>
  )
}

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
            {s.porcentajeMeta}% de la meta. {goalGap(s)}
          </p>
        </>
      )}
      {s.ahorroPlaneado > s.ahorroFijo && (
        <p className="text-warn">El ahorro fijo bajó de {formatCOP(s.ahorroPlaneado)} a {formatCOP(s.ahorroFijo)} para cubrir los gastos.</p>
      )}
      {onChange && (
        <>
          <button type="button" className={`${phoneBtn.pill} bg-primary-container text-primary-dark`} onClick={() => setEditing('base')}>Cambiar ahorro fijo</button>
          <button type="button" className={`${phoneBtn.pill} bg-primary-container text-primary-dark`} onClick={() => setEditing('goal')}>Cambiar meta</button>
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
