import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Icon, PATHS } from './icons'
import { useHoldLayout, useLayoutIsPhone } from './useIsPhone'

interface Props {
  title: string
  onClose: () => void
  /** Whether Esc closes it. Turn it off for a dialog whose content cannot be shown again (a temporary password). */
  dismissable?: boolean
  /** Sits at the bottom edge on a phone, like a sheet. */
  docked?: boolean
  /** Takes the whole screen on a phone. */
  full?: boolean
  children: ReactNode
}

// Native <dialog> as a modal (focus trap and Esc come for free), titled for assistive technology. Mount it when it is
// needed and unmount it from onClose.
export function Modal({ title, onClose, dismissable = true, docked = false, full = false, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const phone = useLayoutIsPhone()
  useHoldLayout()

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); if (dismissable) onClose() }}
      className={`m-auto w-[min(92vw,28rem)] rounded-3xl bg-white p-6 text-zinc-900 shadow-xl backdrop:bg-black/40 ${docked ? DOCKED : ''} ${full ? 'max-md:m-0 max-md:h-dvh max-md:max-h-dvh max-md:w-full max-md:max-w-full max-md:rounded-none' : ''}`}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="min-w-0 text-lg font-medium text-primary">{title}</h2>
        {full && phone && (
          <button type="button" aria-label="Cerrar" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-zinc-100">
            <Icon d={PATHS.close} />
          </button>
        )}
      </div>
      {children}
    </dialog>
  )
}

export const DOCKED = 'max-md:mx-0 max-md:mb-0 max-md:w-full max-md:max-w-full max-md:rounded-b-none'
export const modalLabel = 'flex flex-col gap-1 text-sm font-medium text-zinc-600'
export const modalCancel = 'h-10 rounded-full px-5 font-medium text-primary hover:bg-primary-container'
