import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useBoardPath } from './useBoardPath'

// The first-run guide: steps 0-3 on Recurrentes (ingresos, gastos fijos, presupuesto, ahorro), 4 on Meses (create the
// first month) and 5 on the month that was just created. The step lives in sessionStorage so a reload keeps the place;
// whether the guide is closed for good lives in the account (users.tour_done).
export const LAST_PLANTILLAS_STEP = 3
export const MONTHS_STEP = 4
export const MONTH_STEP = 5
export const TOTAL_STEPS = 6

const KEY = 'finanzas.tour'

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

const stored = (): number | null => {
  const n = Number(sessionStorage.getItem(KEY))
  return sessionStorage.getItem(KEY) !== null && Number.isInteger(n) && n >= 0 && n < TOTAL_STEPS ? n : null
}

export function TourProvider({ eligible, children }: { eligible: boolean; children: ReactNode }) {
  const { user, setTourDone } = useAuth()
  const nav = useNavigate()
  const boardPath = useBoardPath()
  const { pathname } = useLocation()
  const [current, setCurrent] = useState<number | null>(stored)
  // Set when closing the guide could not be saved, so it does not reopen at once in this session.
  const [dismissed, setDismissed] = useState(false)
  const step = eligible ? current : null

  const set = useCallback((next: number | null) => {
    setCurrent(next)
    if (next === null) sessionStorage.removeItem(KEY)
    else sessionStorage.setItem(KEY, String(next))
  }, [])

  // Each step has its page; going to a step from another page takes the person there.
  const path = useRef(pathname)
  path.current = pathname
  useEffect(() => {
    if (step === null || step === MONTH_STEP) return
    const page = boardPath(step === MONTHS_STEP ? '/' : '/plantillas')
    if (path.current !== page) nav(page)
  }, [step, boardPath, nav])

  const value = useMemo<Tour>(() => ({
    step,
    eligible,
    shouldStart: eligible && !!user && user.tourDone === false && current === null && !dismissed,
    start: () => set(0),
    go: set,
    finish: async () => {
      set(null)
      try { await setTourDone(true) } catch { setDismissed(true) }
    },
  }), [step, eligible, user, current, dismissed, set, setTourDone])

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>
}
