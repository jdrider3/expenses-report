import type { CloseReport } from '../api'
import { formatCOP } from '../util'
import { ReportLines } from './ReportLines'

const DESTINATION = {
  Ahorro: 'El saldo se envió a Ahorro',
  Siguiente: 'El saldo se envió al saldo del mes siguiente',
} as const

// The stored report of a closed month.
export function CloseReportView({ report }: { report: CloseReport }) {
  return (
    <div className="flex flex-col gap-3 px-4 pb-4">
      <ReportLines summary={report.summary} />
      <p className="font-medium">{DESTINATION[report.destination]}</p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
        <dt className="text-zinc-600">Ahorro inicial</dt>
        <dd className="text-right">{formatCOP(report.ahorroBase)}</dd>
        <dt className="text-zinc-600">Ahorro al cierre</dt>
        <dd className="text-right font-medium">{formatCOP(report.ahorroCierre)}</dd>
        {report.ahorroMeta > 0 && (
          <>
            <dt className="text-zinc-600">Meta de ahorro</dt>
            <dd className="text-right">{formatCOP(report.ahorroMeta)}</dd>
          </>
        )}
      </dl>
      {report.pendingIncomes.length > 0 && (
        <p className="text-sm text-warn">Ingresos que seguían pendientes al cerrar: {report.pendingIncomes.join(', ')}.</p>
      )}
    </div>
  )
}
