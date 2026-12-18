import { useState } from 'react'
import { useBusy } from '../../ui/useBusy'
import { useConfirm } from '../../ui/useConfirm'
import { errorMessage } from '../../util'

// A sheet closes once its write succeeds and stays open, saying why, when it fails.
export function useSheetAction(onClose: () => void) {
  const [error, setError] = useState('')
  const [busy, run] = useBusy()
  const { ask, dialog } = useConfirm()

  const attempt = (work: () => Promise<unknown>) => {
    setError('')
    return run(async () => {
      try {
        await work()
        onClose()
      } catch (err) {
        setError(errorMessage(err))
      }
    })
  }

  const remove = async (name: string, work: () => Promise<unknown>) => {
    if (await ask(`¿Eliminar ${name}?`)) await attempt(work)
  }

  return { error, busy, attempt, remove, dialog }
}
