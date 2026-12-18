import { useEffect, useRef, type ReactNode } from 'react'
import { btn } from './styles'
import { TOTAL_STEPS, type TourTarget } from './tour'
import { useHoldLayout } from './useIsPhone'

interface Props {
  step: number
  /** The page element to light up: the one with data-tour="<target>". */
  target: TourTarget
  title: string
  children?: ReactNode
  onBack?: () => void
  onNext?: () => void
  nextLabel?: string
  /** Why Siguiente is not available yet. Shown while nextDisabled. */
  nextHint?: string
  nextDisabled?: boolean
  onSkip: () => void
}

const LIFT = ['relative', 'z-[60]', 'ring-4', 'ring-primary', 'scroll-mt-20']

// Each step starts with the focus on its title, so a screen reader reads where the guide is.
function StepTitle({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  return <h2 ref={ref} tabIndex={-1} className="mt-0.5 text-lg font-medium text-primary outline-none">{children}</h2>
}

// A step of the first-run guide: the page goes dark except for one section, which stays usable, and a card with the
// explanation (and the form to try it) docks at the bottom of the screen, a sheet on a phone.
export function Coachmark({ step, target, title, children, onBack, onNext, nextLabel = 'Siguiente', nextHint, nextDisabled = false, onSkip }: Props) {
  useHoldLayout()
  useEffect(() => {
    let lifted: HTMLElement | null = null
    const find = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`)
      if (!el || el === lifted) return
      lifted?.classList.remove(...LIFT)
      lifted = el
      el.classList.add(...LIFT)
      el.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    }
    find()
    // The page may still be loading its data: look again as it changes.
    const watch = new MutationObserver(find)
    watch.observe(document.body, { childList: true, subtree: true })
    return () => { watch.disconnect(); lifted?.classList.remove(...LIFT) }
  }, [target])

  return (
    <>
      <div className="fixed inset-0 z-[55] bg-black/55" aria-hidden="true" />
      <div
        role="dialog"
        aria-label={`Guía: ${title}`}
        className="fixed inset-x-0 bottom-0 z-[70] max-h-[65vh] overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:inset-x-auto sm:bottom-4 sm:left-1/2 sm:w-[28rem] sm:-translate-x-1/2 sm:rounded-3xl"
      >
        <p className="text-xs text-zinc-500">Paso {step + 1} de {TOTAL_STEPS}</p>
        <StepTitle key={step}>{title}</StepTitle>
        <div className="mt-1 text-sm text-zinc-600">{children}</div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <button type="button" className="text-sm text-zinc-500 underline" onClick={onSkip}>Saltar guía</button>
          <div className="flex items-center gap-2">
            {onBack && <button type="button" className="h-10 rounded-full px-5 font-medium text-primary hover:bg-primary-container" onClick={onBack}>Atrás</button>}
            {onNext && <button type="button" disabled={nextDisabled} className={btn.filled} onClick={onNext}>{nextLabel}</button>}
          </div>
        </div>
        {nextDisabled && nextHint && <p className="mt-2 text-right text-xs text-zinc-500">{nextHint}</p>}
      </div>
    </>
  )
}
