import type { Summary } from '../api'
import { btn } from '../ui/styles'
import { formatCOP } from '../util'

function consequence(s: Summary): string {
  if (s.saldoMes > 0) return 'Ese dinero sale de tu saldo, así que baja lo que llegas a destinar a la meta. Si el saldo se acaba, empieza a bajar el ahorro fijo.'
  if (s.saldoMes < 0) return 'Ya no queda saldo ni ahorro fijo: el mes quedó en negativo.'
  if (s.ahorroPlaneado > s.ahorroFijo) {
    return `Ya no queda saldo disponible, así que el ahorro fijo bajó a ${formatCOP(s.ahorroFijo)} de los ${formatCOP(s.ahorroPlaneado)} que apartaste.`
  }
  return 'Ya no queda saldo disponible: lo que gastes desde ahora baja el ahorro fijo.'
}

// Shown after an expense leaves Gastos del día a día over its budget: that money is no longer budgeted, so it comes out of what
// was going to the savings. While there is Saldo left it lowers the progress toward the goal; once there is none, the
// fixed Ahorro itself goes down, and only when that is used up too does the Saldo turn negative. The numbers come from
// the backend Summary.
export function OverspendNotice({ s, onDismiss }: { s: Summary; onDismiss: () => void }) {
  const over = formatCOP(-s.disponibleFondo)
  return (
    <div role="alert" className="mx-4 mb-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-warn-container px-4 py-3 text-warn">
      <div>
        <p className="font-medium">Superaste el presupuesto de Gastos del día a día por {over}.</p>
        <p>{consequence(s)}</p>
      </div>
      <button type="button" className={btn.tonal} onClick={onDismiss}>Entendido</button>
    </div>
  )
}
