import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useBoardPath } from './useBoardPath'

// The first-run guide: four steps on Plan Mensual (ingresos, gastos fijos, presupuesto, ahorro), one on Meses (create
// the first month) and one on the month that was just created. The step lives in sessionStorage, under the account's
// own key so nobody inherits another person's place, and a reload keeps it; whether the guide is closed for good
// lives in the account (users.tour_done).
export const STEP = { ingresos: 0, fijos: 1, presupuesto: 2, ahorro: 3, crearMes: 4, mes: 5 } as const
export const TOTAL_STEPS = Object.keys(STEP).length
/** Steps drawn over Plan Mensual: the first four. */
export const isPlantillasStep = (step: number | null): step is number => step !== null && step <= STEP.ahorro

/** What a step lights up: the `tour` prop of a Section (or a data-tour attribute) with the same name. */
export type TourTarget = 'ingresos' | 'fijos' | 'presupuesto' | 'ahorro' | 'crear-mes' | 'mes'

const keyOf = (userId: number | undefined) => `finanzas.tour.${userId ?? 'anon'}`

interface Tour {
  /** The step on screen, or null while there is no guide. */
  step: number | null
  /** True when the guide should open by itself: an own board, and the guide never closed. */
  shouldStart: boolean
  /** The guide can be shown in this board (it is the user's own). */
  eligible: boolean
  start: () => void
  go: (step: number) => void
  /** Closes the guide for good: finished or skipped. */
  finish: () => Promise<void>
}

// Outside a provider (a page rendered on its own) there is no guide.
const NONE: Tour = { step: null, shouldStart: false, eligible: false, start: () => {}, go: () => {}, finish: async () => {} }
const TourContext = createContext<Tour>(NONE)
export const useTour = () => useContext(TourContext)

const stored = (key: string): number | null => {
  const raw = sessionStorage.getItem(key)
  const n = Number(raw)
  return raw !== null && Number.isInteger(n) && n >= 0 && n < TOTAL_STEPS ? n : null
}

export function TourProvider({ eligible, children }: { eligible: boolean; children: ReactNode }) {
  const { user, setTourDone } = useAuth()
  const nav = useNavigate()
  const boardPath = useBoardPath()
  const { pathname } = useLocation()
  const key = keyOf(user?.id)
  const [current, setCurrent] = useState<number | null>(() => stored(key))
  // Another account on the same tab (the provider outlives a sign-out and sign-in): start from its own place.
  const [owner, setOwner] = useState(key)
  if (owner !== key) { setOwner(key); setCurrent(stored(key)) }
  // Set when closing the guide could not be saved, so it does not reopen at once in this session.
  const [dismissed, setDismissed] = useState(false)
  const step = eligible ? current : null

  const set = useCallback((next: number | null) => {
    setCurrent(next)
    if (next === null) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, String(next))
  }, [key])

  // Each step has its page; going to a step from another page takes the person there.
  const path = useRef(pathname)
  path.current = pathname
  useEffect(() => {
    if (step === null || step === STEP.mes) return
    const page = boardPath(step === STEP.crearMes ? '/' : '/plantillas')
    if (path.current !== page) nav(page)
  }, [step, boardPath, nav])

  const start = useCallback(() => set(STEP.ingresos), [set])

  const value = useMemo<Tour>(() => ({
    step,
    eligible,
    shouldStart: eligible && !!user && user.tourDone === false && current === null && !dismissed,
    start,
    go: set,
    finish: async () => {
      set(null)
      try { await setTourDone(true) } catch { setDismissed(true) }
    },
  }), [step, eligible, user, current, dismissed, start, set, setTourDone])

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>
}
