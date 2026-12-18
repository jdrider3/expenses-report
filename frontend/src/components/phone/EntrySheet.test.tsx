import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { api } from '../../api'
import { fixed } from '../../test/fixtures'
import { EntrySheet, entryName } from './EntrySheet'

vi.mock('../../api', () => ({ api: { saveFixed: vi.fn() } }))

const entry = { kind: 'fixed' as const, e: fixed() }

describe('EntrySheet', () => {
  it('says what the button will do, and hands back a way to undo it', async () => {
    const onSaved = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    render(<EntrySheet entry={entry} locked={false} onClose={onClose} onSaved={onSaved} />)
    await userEvent.click(screen.getByRole('button', { name: /Marcar como pagado/ }))
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ message: `${entryName(entry)}: Pagado` }))
    expect(onClose).toHaveBeenCalled()
    await onSaved.mock.calls[0][0].undo()
    expect(api.saveFixed).toHaveBeenLastCalledWith(entry.e)
  })

  it('only shows a locked entry', () => {
    render(<EntrySheet entry={entry} locked onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.getByRole('button')).toHaveAccessibleName('Cerrar')
  })
})
