import { useState } from 'react'
import { formatCOP } from '../util'
import { IconButton, PATHS } from './icons'
import { MoneyInput } from './MoneyInput'
import { useReadOnly } from './readOnly'
import { btn, field } from './styles'
import { useBusy } from './useBusy'
import { useConfirm } from './useConfirm'

interface Props {
  /** What the amount is, in lower case where it reads well: names the field and the questions. */
  label: string
  value: number
  /** What the locked amount shows when that is not the value itself (the value stays what is edited). */
  display?: number
  onSave: (amount: number) => Promise<void>
  /** Said when asking to unlock: what changing this amount affects. */
  warning: string
}

// An amount that is not meant to be changed casually: once it has a value it is locked and shown as text. The padlock asks
// first; then it can be edited and saved, and it locks again. Without a value there is nothing to protect, so it starts
// open. Give it a key that changes with the saved value so the draft and the lock start over after saving. The caller
// shows what went wrong when saving fails.
export function AmountEditor({ label, value, display = value, onSave, warning }: Props) {
  const readOnly = useReadOnly()
  const [unlocked, setUnlocked] = useState(false)
  const [draft, setDraft] = useState(value)
  const [busy, run] = useBusy()
  const { ask, dialog } = useConfirm()

  if (readOnly) return <>{formatCOP(display)}</>
  if (value > 0 && !unlocked) {
    const unlock = async () => {
      if (await ask(warning, { title: `Cambiar ${label}`, confirmLabel: 'Desbloquear' })) setUnlocked(true)
    }
    return (
      <span className="flex items-center justify-end gap-1">
        {formatCOP(display)}
        <IconButton label={`Desbloquear ${label}`} d={PATHS.lock} tone="primary" onClick={unlock} />
        {dialog}
      </span>
    )
  }
  return (
    <span className="flex items-center justify-end gap-2">
      <MoneyInput aria-label={label} className={`${field} w-36 text-right text-sm text-zinc-900`} value={draft} onChange={setDraft} />
      {draft !== value && <button type="button" disabled={busy} className={btn.tonal} onClick={() => run(() => onSave(draft))}>Guardar</button>}
      {value > 0 && <IconButton label={`Bloquear ${label}`} d={PATHS.lockOpen} tone="primary" onClick={() => { setDraft(value); setUnlocked(false) }} />}
    </span>
  )
}
