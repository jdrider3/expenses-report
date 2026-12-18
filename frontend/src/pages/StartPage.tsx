import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { api } from '../api'
import { STEP, useTour } from '../ui/tour'
import { useBoardPath } from '../ui/useBoardPath'
import { useIsPhone } from '../ui/useIsPhone'
import MonthsPage from './MonthsPage'

// Where a board opens. On a phone that is the current month, when there is one; otherwise the list of months.
export default function StartPage() {
  const narrow = useIsPhone()
  // Decided when the board opens: turning the phone later must not move the person.
  const [phone] = useState(narrow)
  // The first-run guide's step on this page needs the form of the list.
  const guided = useTour().step === STEP.crearMes
  const boardPath = useBoardPath()
  const [current, setCurrent] = useState<number | null>()
  const redirects = phone && !guided

  useEffect(() => {
    if (!redirects) return
    const now = new Date()
    api.listMonths().then(
      (months) => setCurrent(months.find((m) => m.year === now.getFullYear() && m.month === now.getMonth() + 1)?.id ?? null),
      // The list page reports the failure itself.
      () => setCurrent(null),
    )
  }, [redirects])

  if (!redirects || current === null) return <MonthsPage />
  if (current === undefined) return <p className="p-6 text-zinc-500">Cargando…</p>
  return <Navigate to={boardPath(`/meses/${current}`)} replace />
}
