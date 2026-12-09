import type { Summary } from '../api'
import { btn } from '../ui/styles'
import { formatCOP } from '../util'

// Shown after an expense leaves Otros gastos over its budget: that money is no longer budgeted, so it comes out of what
// was going to the savings. While there is Saldo left it lowers the progress toward the goal; once there is none, the
// fixed Ahorro itself starts going down. The numbers come from the backend Summary.
export function OverspendNotice({ s, onDismiss }: { s: Summary; onDismiss: () => void }) {
  const over = formatCOP(-s.disponibleFondo)
  return (
    <div role="alert" className="mx-4 mb-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-warn-container px-4 py-3 text-warn">
      <div>
        <p className="font-medium">Superaste el presupuesto de Otros gastos por {over}.</p>
        {s.saldoMes >= 0 ? (
          <p>Ese dinero se toma de tu ahorro: baja el saldo con el que llegas a la meta.</p>
        ) : (
          <p>
            Ya no queda saldo disponible, así que el ahorro fijo está bajando
            {s.ahorroFijo > 0 ? `: este mes ahorrarías ${formatCOP(s.ahorroPosible)} de los ${formatCOP(s.ahorroFijo)} que apartaste` : ''}.
          </p>
        )}
      </div>
      <button type="button" className={btn.tonal} onClick={onDismiss}>Entendido</button>
    </div>
  )
}
