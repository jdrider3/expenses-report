import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, type DebtDetail, type DebtInput } from '../api'
import { AbonoDialog } from '../components/AbonoDialog'
import { DebtDialog } from '../components/DebtDialog'
import { PhoneDebt } from '../components/phone/PhoneDebt'
import { EntityBadge } from '../ui/EntityBadge'
import { ProgressBar } from '../ui/ProgressBar'
import { Section, TableWrap, Th } from '../ui/Section'
import { btn, t } from '../ui/styles'
import { useLayoutIsPhone } from '../ui/useIsPhone'
import { useReadOnly } from '../ui/readOnly'
import { useBoardPath } from '../ui/useBoardPath'
import { useBusy } from '../ui/useBusy'
import { useCrumb } from '../ui/crumb'
import { useConfirm } from '../ui/useConfirm'
import { debtEntryName, errorMessage, formatCOP } from '../util'

export default function DebtPage() {
  const id = Number(useParams().id)
  return <Debt key={id} id={id} />
}

function Debt({ id }: { id: number }) {
  const nav = useNavigate()
  const boardPath = useBoardPath()
  const readOnly = useReadOnly()
  const phone = useLayoutIsPhone()
  const [detail, setDetail] = useState<DebtDetail | null>(null)
  const [dialogOpen, setDialogOpen] = useState<'edit' | 'abono' | null>(null)
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const { ask, dialog } = useConfirm()
  useCrumb(detail?.debt.name ?? '')

  useEffect(() => { api.getDebt(id).then(setDetail).catch((e) => setError(errorMessage(e))) }, [id])

  const act = (change: () => Promise<DebtDetail>) => {
    setError('')
    return run(async () => {
      try {
        setDetail(await change())
      } catch (e) {
        setError(errorMessage(e))
      }
    })
  }

  const remove = async () => {
    if (!(await ask(`¿Eliminar la deuda ${detail?.debt.name} y su historial?`))) return
    try {
      await api.deleteDebt(id)
      nav(boardPath('/deudas'))
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  const alert = error && <p role="alert" className="rounded-2xl bg-neg/10 px-4 py-3 text-neg">Error: {error}</p>

  if (!detail) {
    return (
      <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
        {alert || <p className="text-zinc-500">Cargando…</p>}
      </main>
    )
  }

  const { debt, schedule, history, canUndo } = detail
  const facts: [string, string][] = [
    ['Saldo actual', formatCOP(debt.balance)],
    ['Monto original', formatCOP(debt.originalAmount)],
    ['Tasa', `${String(debt.rate).replace('.', ',')} % ${debt.rateType === 'EA' ? 'E.A.' : 'M.V.'}`],
    ['Cuota', formatCOP(debt.payment)],
    ...(debt.paid ? [] : [['Cuota actual', `${debt.nextNumber} de ${debt.totalCuotas}`], ['Termina', debt.endDate]] as [string, string][]),
  ]

  // An edit saves through here so the page shows the recalculated table.
  const save = async (input: DebtInput) => setDetail(await api.updateDebt(id, input))

  const dialogs = (
    <>
      {dialogOpen === 'edit' && <DebtDialog title="Editar deuda" initial={debt} onSubmit={save} onClose={() => setDialogOpen(null)} />}
      {dialogOpen === 'abono' && (
        <AbonoDialog
          onSubmit={async (amount, date, strategy) => setDetail(await api.addDebtAbono(id, amount, date, strategy))}
          onClose={() => setDialogOpen(null)}
        />
      )}
      {dialog}
    </>
  )

  if (phone) {
    return (
      <>
        <PhoneDebt
          detail={detail}
          error={error}
          onPay={async (number) => { setError(''); setDetail(await api.payDebtInstallment(id, number)) }}
          onUndo={async () => { setError(''); setDetail(await api.undoDebtEntry(id)) }}
          onEdit={() => setDialogOpen('edit')}
          onAbono={() => setDialogOpen('abono')}
          onDelete={remove}
        />
        {dialogs}
      </>
    )
  }

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-medium">
          {debt.name}
          {debt.entity && (
            <span className="ml-3 inline-flex items-center gap-2 align-middle text-base font-normal text-zinc-500">
              <EntityBadge name={debt.entity} size="md" />
              {debt.entity}
            </span>
          )}
        </h1>
        {!readOnly && (
          <div className="flex gap-2">
            <button type="button" className={btn.tonal} onClick={() => setDialogOpen('edit')}>Editar</button>
            <button type="button" className={btn.danger} onClick={remove}>Eliminar</button>
          </div>
        )}
      </div>
      {alert}

      <section aria-label="Resumen" className="space-y-3 rounded-3xl bg-white/80 p-5">
        <dl className="flex flex-wrap gap-8">
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt className="text-xs text-zinc-500">{name}</dt>
              <dd className="text-lg font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        <ProgressBar original={debt.originalAmount} balance={debt.balance} label={`Avance de ${debt.name}`} />
        {debt.mismatch && (
          <p className="rounded-2xl bg-warn/10 px-4 py-2 text-sm text-warn">
            Con este saldo, tasa y cuota la deuda termina en la cuota {debt.lastNumber}, no en la {debt.totalCuotas}. Revisa los datos o los seguros.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {!debt.paid && !readOnly && (
            <>
              <button type="button" disabled={busy} className={btn.filled} onClick={() => act(() => api.payDebtInstallment(id, debt.nextNumber))}>
                Registrar pago
              </button>
              <button type="button" className={btn.tonal} onClick={() => setDialogOpen('abono')}>Abono extraordinario</button>
            </>
          )}
          {debt.paid && <p className="font-medium text-ok">Deuda pagada</p>}
          {canUndo && !readOnly && (
            <button type="button" disabled={busy} className={btn.tonal} onClick={() => act(() => api.undoDebtEntry(id))}>
              Deshacer último
            </button>
          )}
        </div>
      </section>

      {schedule.length > 0 && (
        <Section title="Tabla de amortización" total={`${schedule.length} cuotas`}>
          <TableWrap>
            <table className={t.table}>
              <thead>
                <tr><Th>N.º</Th><Th>Fecha</Th><Th right>Interés</Th><Th right>Capital</Th><Th right>Seguros</Th><Th right>Cuota</Th><Th right>Saldo</Th></tr>
              </thead>
              <tbody>
                {schedule.map((r) => (
                  <tr key={r.number} className={t.tr}>
                    <td className={t.td}>{r.number}</td>
                    <td className={`${t.td} whitespace-nowrap`}>{r.date}</td>
                    {[r.interest, r.principal, r.insurance, r.payment, r.balance].map((n, i) => (
                      <td key={i} className={`${t.td} whitespace-nowrap text-right`}>{formatCOP(n)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Section>
      )}

      {history.length > 0 && (
        <Section title="Historial">
          <TableWrap>
            <table className={t.table}>
              <thead><tr><Th>Fecha</Th><Th>Movimiento</Th><Th right>Valor</Th></tr></thead>
              <tbody>
                {history.map((e) => (
                  <tr key={e.id} className={t.tr}>
                    <td className={`${t.td} whitespace-nowrap`}>{e.date}</td>
                    <td className={t.td}>{debtEntryName(e)}</td>
                    <td className={`${t.td} text-right`}>{formatCOP(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        </Section>
      )}

      {dialogs}
    </main>
  )
}
